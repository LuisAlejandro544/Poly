/**
 * Motor 3D principal del FPS táctico (Three.js + Rust WebAssembly + Blender GLB + Lua 5.5).
 *
 * Actúa como orquestador ligero coordinando los módulos especializados en `src/game/engine/`:
 * - `rendererSetup.ts`: WebGLRenderer, detección Software WebGL, RoomEnvironment PBR y perfiles gráficos.
 * - `vfxPool.ts`: trazadoras balísticas, chispas de impacto, casquillos físicos y fogonazos Zero-GC.
 * - `weaponRigManager.ts`: viewmodels 3D de armas en primera persona y vitrina de Armería.
 * - `botVisualSync.ts`: sincronización visual de bots, animaciones NLA y eventos de combate WASM.
 * - `inputController.ts`: teclado, ratón, PointerLock, resize y entrada virtual táctil.
 */

import * as THREE from 'three';
import initWasm, { TacticalWorld } from '../wasm/pkg/tactical_core.js';
import collidersData from './metropolitanoColliders.json';
import { loadAllBlenderAssets, type BlenderAssetBundle } from './blenderAssetLoader';
import { initLuaRuntime, type LuaRuntimeState, type WeaponId, type WeaponSpec } from '../lua/luaRuntime';
import {
  applyReloadComplete,
  canStartReload,
  computeWeaponSpread,
  consumeAmmo,
  createFullAmmoState,
  getBotDifficultyProfile,
  getEffectiveFrameIntervalMs,
  shouldRunRenderLoop,
} from './rules';
import type {
  ColliderBox,
  GameSettings,
  HudSnapshot,
  KillFeedItem,
  LoadProgressState,
  MinimapBlip,
  ScreenState,
  VirtualInputState,
  WalkableSurface,
  WeaponAmmoState,
} from './types';
import { soundEngine } from '../audio/soundEngine';
import { getActiveAlphaRawOverrides, hydrateAlphaRawFromNativeDisk } from './alphaRawUpdater';
import {
  hydrateAlphaReleaseFromDisk,
  loadActiveAlphaReleaseBinary,
  markAlphaReleaseFallbackError,
} from './alphaReleaseUpdater';
import {
  acquireCombatDisplayLock,
  releaseCombatDisplayLock,
  triggerTacticalVibration,
} from './mobileDeviceBridge';
import type { WeaponInstanceRig } from './engine/types';
import {
  applyGraphicsProfileToRenderer,
  createFpsRendererAndScene,
  waitForSoftwareGlFrame,
} from './engine/rendererSetup';
import type { SkyAtmosphereHandle } from './engine/skyAtmosphere';
import { enhanceMapPbrVisuals } from './engine/pbrMaterialEnhancer';
import { buildMapDestructionAndClimb } from './engine/mapDestructionAndClimb';
import {
  computeCompensatedElevatedShotPitch,
  resolveVerticalClimbStep,
} from './engine/surfacePhysics';
import { VfxPoolManager } from './engine/vfxPool';
import {
  buildArmoryShowcaseRigs,
  buildFirstPersonWeaponRigs,
} from './engine/weaponRigManager';
import { BotVisualManager, pushKillFeedEntry } from './engine/botVisualSync';
import { FpsInputController } from './engine/inputController';

// Objetos scratch pre-asignados para cero recolección de basura (Zero-GC) en el bucle de render
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _eulerA = new THREE.Euler(0, 0, 0, 'YXZ');

export class FpsEngine {
  private mountEl: HTMLElement;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight | null = null;
  private muzzleLight!: THREE.PointLight;
  private skyAtmosphere!: SkyAtmosphereHandle;
  private isSoftwareGl = false;
  private isMobile = false;
  private lastShadowMapSize = 1024;
  private shadowsEnabled = true;
  private shadowUpdateInterval: 1 | 2 | 3 = 1;
  private shadowFrameCounter = 0;

  private vfx!: VfxPoolManager;
  private botVisuals!: BotVisualManager;
  private input!: FpsInputController;

  private luaRuntime: LuaRuntimeState | null = null;
  private world: TacticalWorld | null = null;
  private assets: BlenderAssetBundle | null = null;
  private alphaReleaseWarning: string | null = null;
  private usingAlphaReleaseWasm = false;

  // Escena del mapa y armas en primera persona / Armería
  private mapRoot: THREE.Object3D | null = null;
  private activeColliders: ColliderBox[] = [];
  private walkableSurfaces: WalkableSurface[] = [];
  private weaponAnchor = new THREE.Group();
  private weaponRigs: Partial<Record<WeaponId, WeaponInstanceRig>> = {};
  private activeWeaponId: WeaponId = 'ak47';

  private armoryRig: THREE.Group = new THREE.Group();
  private armoryWeaponRigs: Partial<Record<WeaponId, WeaponInstanceRig>> = {};
  private armorySelectedWeapon: WeaponId = 'ak47';
  private armoryYaw = -0.55;
  private armoryPitch = 0.08;
  private armoryFlashTimer = 0;

  // Estado de simulación, ciclo de vida y bucle
  private screenState: ScreenState = 'title';
  private settings: GameSettings;
  private initialized = false;
  private initializing = false;
  private destroyed = false;
  private appSuspended = false;
  private pageHidden = typeof document !== 'undefined' ? document.hidden : false;
  private loopActive = false;
  private frameId = 0;
  private lastTimeMs = 0;
  private flyoverTime = 0;

  // Estado de combate y movimiento vertical del jugador
  private playerY = 0;
  private playerVy = 0;
  private playerGrounded = true;
  private yaw = 0;
  private pitch = 0;
  private recoilPitch = 0;
  private recoilYaw = 0;
  private recoilBloom = 0;
  private fireCooldown = 0;
  private muzzleFlashTimer = 0;
  private reloadTimer = 0;
  private reloading = false;
  private adsBlend = 0;
  private walkBobPhase = 0;
  private stepAccum = 0;
  private hitmarkerTimer = 0;
  private hitmarkerKind: 'none' | 'body' | 'head' = 'none';
  private damageFlash = 0;
  private shotsFired = 0;
  private shotsHit = 0;
  private hudEmitTimer = 0;
  private killFeed: KillFeedItem[] = [];
  private nextKillId = 1;

  private ammoState: Record<WeaponId, WeaponAmmoState> = {
    ak47: { mag: 30, reserve: 150 },
    glock18: { mag: 20, reserve: 120 },
  };

  // Callbacks hacia React
  private onHudUpdate: (hud: HudSnapshot) => void;
  private onScreenStateChange: (state: ScreenState) => void;
  private onLoadProgress: (progress: LoadProgressState) => void;

  constructor(
    mountEl: HTMLElement,
    initialSettings: GameSettings,
    callbacks: {
      onHudUpdate: (hud: HudSnapshot) => void;
      onScreenStateChange: (state: ScreenState) => void;
      onLoadProgress: (progress: LoadProgressState) => void;
    }
  ) {
    this.mountEl = mountEl;
    this.settings = { ...initialSettings };
    this.onHudUpdate = callbacks.onHudUpdate;
    this.onScreenStateChange = callbacks.onScreenStateChange;
    this.onLoadProgress = callbacks.onLoadProgress;

    const setup = createFpsRendererAndScene(this.mountEl, this.settings.fov);
    this.renderer = setup.renderer;
    this.scene = setup.scene;
    this.camera = setup.camera;
    this.sunLight = setup.sunLight;
    this.muzzleLight = setup.muzzleLight;
    this.skyAtmosphere = setup.skyAtmosphere;
    this.isSoftwareGl = setup.isSoftwareGl;
    this.isMobile = setup.isMobile;

    this.camera.add(this.weaponAnchor);
    this.weaponAnchor.visible = false;
    this.armoryRig.visible = false;
    this.scene.add(this.armoryRig);

    this.vfx = new VfxPoolManager(this.scene);
    this.botVisuals = new BotVisualManager(this.scene, this.vfx);
    this.input = new FpsInputController({
      getScreenState: () => this.screenState,
      getActiveWeaponId: () => this.activeWeaponId,
      getTouchMode: () => this.settings.touchMode,
      getCanvasElement: () => this.renderer.domElement,
      getMountElement: () => this.mountEl,
      setScreenState: (next) => this.setScreenState(next),
      requestPointerLock: () => this.requestPointerLock(),
      applyLookDelta: (dx, dy) => this.applyLookDelta(dx, dy),
      onResize: (w, h) => {
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(w, h);
        if (!this.loopActive && (this.screenState === 'paused' || this.screenState === 'gameover')) {
          this.renderWithShadowBudget();
        }
      },
    });

    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.applyGraphicsProfile(this.settings);
    this.syncLoopState();
  }

  private onVisibilityChange = (): void => {
    this.pageHidden = document.hidden;
    this.syncLoopState();
  };

  private applyGraphicsProfile(settings: GameSettings): void {
    const { profile, shadowMapSize } = applyGraphicsProfileToRenderer(
      this.renderer,
      this.scene,
      this.sunLight,
      this.mountEl,
      settings,
      this.isSoftwareGl,
      this.isMobile,
      this.lastShadowMapSize
    );
    this.lastShadowMapSize = shadowMapSize;
    this.shadowsEnabled = profile.shadowsEnabled;
    this.shadowUpdateInterval = profile.shadowUpdateInterval;
    this.shadowFrameCounter = Math.max(0, profile.shadowUpdateInterval - 1);
    this.vfx.applyQualityLimits(profile.maxCasings, profile.maxTracers, profile.dustVisible);
    this.botVisuals.updateShadows(profile.shadowsEnabled);
  }

  /**
   * Inicializa Rust WASM, Lua 5.5 VM, muestras de audio y modelos .glb de Blender.
   */
  public async initializeCoreAssets(): Promise<void> {
    if (this.initialized || this.initializing) return;
    this.initializing = true;

    try {
      this.onLoadProgress({
        percent: 8,
        stageLabel: 'Sincronizando Caché Nativa y Rust WASM',
        detailLabel: 'Hidratando almacenamiento local y preparando WebAssembly...',
      });
      await Promise.all([
        hydrateAlphaRawFromNativeDisk(),
        hydrateAlphaReleaseFromDisk(),
      ]);

      const customWasmBytes = await loadActiveAlphaReleaseBinary('wasm/tactical_core_bg.wasm');
      if (customWasmBytes) {
        try {
          await initWasm(customWasmBytes);
          this.usingAlphaReleaseWasm = true;
        } catch (err) {
          const reason = `El .wasm experimental de alpha-latest falló (${err instanceof Error ? err.message : String(err)}); se restauró el núcleo local.`;
          this.alphaReleaseWarning = reason;
          await markAlphaReleaseFallbackError(reason);
          await initWasm();
        }
      } else {
        await initWasm();
      }

      this.onLoadProgress({
        percent: 18,
        stageLabel: 'Inicializando Lua 5.5 y Audio Táctico',
        detailLabel: 'Evaluando scripts y cargando muestras .ogg...',
      });
      const [luaRuntime] = await Promise.all([
        initLuaRuntime(),
        soundEngine.preloadSounds(),
      ]);
      this.luaRuntime = luaRuntime;

      this.assets = await loadAllBlenderAssets((frac, label) => {
        this.onLoadProgress({
          percent: Math.round(28 + frac * 62),
          stageLabel: 'Cargando Assets 3D de Blender (.glb)',
          detailLabel: label,
        });
      });

      this.onLoadProgress({
        percent: 93,
        stageLabel: 'Sincronizando mapa Metropolitano y Viewmodels',
        detailLabel: 'Construyendo colisionadores AABB y animaciones NLA...',
      });

      const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
      this.buildMapAndWorld(maxAniso);
      this.weaponRigs = buildFirstPersonWeaponRigs(this.assets, this.weaponAnchor, this.vfx, maxAniso);
      this.vfx.initShellCasingPool(this.assets.shellCasing.scene);
      this.armoryWeaponRigs = buildArmoryShowcaseRigs(this.assets, this.armoryRig, this.vfx, maxAniso);

      if (!this.isSoftwareGl) {
        this.renderer.compile(this.scene, this.camera);
      }

      this.initialized = true;
      this.onLoadProgress({
        percent: 100,
        stageLabel: 'Despliegue Listo',
        detailLabel: 'Metropolitano cargado correctamente.',
      });
    } finally {
      this.initializing = false;
    }
  }

  private buildMapAndWorld(maxAnisotropy: number): void {
    if (!this.assets || !this.luaRuntime) return;
    const rules = this.luaRuntime.matchRules;

    this.mapRoot = this.assets.metropolitano.scene;
    enhanceMapPbrVisuals(this.mapRoot, maxAnisotropy);
    const destruction = buildMapDestructionAndClimb(this.mapRoot, maxAnisotropy);
    this.walkableSurfaces = destruction.walkableSurfaces;
    this.mapRoot.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.receiveShadow = true;
        mesh.castShadow = mesh.name !== 'UrbanGround' && mesh.name !== 'RoadMarkings';
      }
      obj.matrixAutoUpdate = false;
      obj.updateMatrix();
    });
    this.scene.add(this.mapRoot);
    this.mapRoot.updateMatrixWorld(true);
    if (this.shadowsEnabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    this.world = new TacticalWorld(
      this.settings.targetScore || rules.targetScore,
      rules.botAccuracy,
      rules.respawnDelay
    );
    const activeColliders = this.resolveInitialColliders();
    this.activeColliders = activeColliders;
    this.applyCollidersToEngine(activeColliders);
  }

  private resolveInitialColliders(): ColliderBox[] {
    const overrides = getActiveAlphaRawOverrides();
    if (overrides?.collidersJson) {
      try {
        const parsed = JSON.parse(overrides.collidersJson) as ColliderBox[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      } catch {
        // Usar colisionadores empaquetados si el JSON experimental es inválido
      }
    }
    return collidersData as ColliderBox[];
  }

  private applyCollidersToEngine(colliders: ColliderBox[]): void {
    this.activeColliders = colliders;
    if (this.world) {
      this.world.clear_colliders();
      for (const c of colliders) {
        this.world.add_collider(c.minX, c.minY, c.minZ, c.maxX, c.maxY, c.maxZ);
      }
    }
  }

  public updateCollidersFromJson(collidersJson: string | null): void {
    if (!collidersJson) {
      this.applyCollidersToEngine(collidersData as ColliderBox[]);
      return;
    }
    try {
      const parsed = JSON.parse(collidersJson) as ColliderBox[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        this.applyCollidersToEngine(parsed);
      }
    } catch {
      this.applyCollidersToEngine(collidersData as ColliderBox[]);
    }
  }

  public startNewMatch(): void {
    if (!this.world || !this.luaRuntime) return;
    const rules = this.luaRuntime.matchRules;
    const allies = Math.max(0, Math.min(6, this.settings.alliesCount));
    const hostiles = Math.max(1, Math.min(8, this.settings.hostilesCount));
    const diffProfile = getBotDifficultyProfile(this.settings.botDifficulty, rules.botAccuracy);

    this.botVisuals.clearAll();
    this.world.reset_match(allies, hostiles, this.settings.targetScore, diffProfile.accuracy);
    const wasmAny = this.world as unknown as {
      set_ai_profile?: (reaction: number, turn: number, dmgScale: number, coverHp: number) => void;
    };
    if (typeof wasmAny.set_ai_profile === 'function') {
      wasmAny.set_ai_profile(
        diffProfile.reactionSec,
        diffProfile.turnSpeedRad,
        diffProfile.damageScale,
        diffProfile.coverHpThreshold
      );
    }

    this.playerY = 0;
    this.playerVy = 0;
    this.playerGrounded = true;
    this.yaw = 0;
    this.pitch = 0;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.recoilBloom = 0;
    this.fireCooldown = 0;
    this.reloading = false;
    this.reloadTimer = 0;
    this.adsBlend = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.killFeed = [];

    this.ammoState = createFullAmmoState(this.luaRuntime.weapons);

    this.switchWeapon('ak47', true);
    this.setScreenState('playing');
    this.emitHudSnapshot();
  }

  public setAppSuspended(suspended: boolean): void {
    if (this.appSuspended === suspended) return;
    this.appSuspended = suspended;
    this.syncLoopState();
  }

  public setScreenState(next: ScreenState): void {
    this.screenState = next;
    document.body.dataset.state = next;

    this.weaponAnchor.visible = next === 'playing' || next === 'paused';
    this.armoryRig.visible = next === 'armory';

    if (next === 'playing') {
      void acquireCombatDisplayLock();
    } else {
      this.muzzleLight.intensity = 0;
      void releaseCombatDisplayLock();
      this.input.clearCombatInputs();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    }

    this.syncLoopState();
    if (!this.loopActive && (next === 'paused' || next === 'gameover')) {
      this.renderWithShadowBudget();
    }

    this.onScreenStateChange(next);
  }

  public updateSettings(next: GameSettings): void {
    const graphicsChanged =
      next.graphicsQuality !== this.settings.graphicsQuality ||
      next.fpsLimit !== this.settings.fpsLimit;
    this.settings = { ...next };
    this.camera.fov = next.fov;
    this.camera.updateProjectionMatrix();
    soundEngine.setVolume(next.volume);
    if (graphicsChanged) {
      this.applyGraphicsProfile(next);
    }
    if (next.touchMode === 'always' && document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
  }

  public getLuaRuntime(): LuaRuntimeState | null {
    return this.luaRuntime;
  }

  public getAlphaReleaseWarning(): string | null {
    return this.alphaReleaseWarning;
  }

  public isUsingAlphaReleaseWasm(): boolean {
    return this.usingAlphaReleaseWasm;
  }

  public selectArmoryWeapon(id: WeaponId): void {
    this.armorySelectedWeapon = id;
    if (this.armoryWeaponRigs.ak47) this.armoryWeaponRigs.ak47.group.visible = id === 'ak47';
    if (this.armoryWeaponRigs.glock18) this.armoryWeaponRigs.glock18.group.visible = id === 'glock18';
    soundEngine.playUiClick(true);
  }

  public triggerArmoryFire(): void {
    const rig = this.armoryWeaponRigs[this.armorySelectedWeapon];
    const spec = this.luaRuntime?.weapons[this.armorySelectedWeapon];
    if (!rig || !spec) return;
    const fireAction = rig.clips['Fire'];
    if (fireAction) {
      fireAction.reset().setEffectiveTimeScale(1.1).play();
    }
    this.armoryFlashTimer = 0.06;
    rig.muzzleFlashGroup.visible = true;
    rig.muzzleFlashGroup.rotation.z = Math.random() * Math.PI * 2;
    rig.muzzlePoint.getWorldPosition(_vecA);
    this.muzzleLight.position.copy(_vecA);
    this.muzzleLight.intensity = 4.5;
    soundEngine.playGunshot(spec.soundProfile, 0);

    if (this.world) {
      rig.ejectionPort.getWorldPosition(_vecA);
      this.world.spawn_casing(_vecA.x, _vecA.y, _vecA.z, 1.4, 1.6, 0.5);
    }
  }

  public triggerArmoryReload(): void {
    const rig = this.armoryWeaponRigs[this.armorySelectedWeapon];
    if (!rig) return;
    const reloadAction = rig.clips['Reload'];
    if (reloadAction) {
      reloadAction.reset().play();
      soundEngine.playReloadSequence(this.armorySelectedWeapon);
    }
  }

  public switchWeapon(id: WeaponId, silent = false): void {
    if (this.activeWeaponId === id && !silent) return;
    this.activeWeaponId = id;
    this.reloading = false;
    this.reloadTimer = 0;

    if (this.weaponRigs.ak47) this.weaponRigs.ak47.group.visible = id === 'ak47';
    if (this.weaponRigs.glock18) this.weaponRigs.glock18.group.visible = id === 'glock18';

    const rig = this.weaponRigs[id];
    if (rig) {
      rig.clips['Reload']?.stop();
      const drawAction = rig.clips['Draw'];
      if (drawAction) {
        drawAction.reset().play();
      }
    }
    if (!silent) {
      soundEngine.playWeaponSwitch(id);
    }
  }

  public requestPointerLock(): void {
    if (this.screenState !== 'playing') return;
    if (this.settings.touchMode === 'always') return;
    try {
      this.renderer.domElement.requestPointerLock?.();
    } catch {
      // Ignorado en navegadores móviles o entornos sin PointerLock
    }
  }

  public setVirtualInput(patch: Partial<VirtualInputState>): void {
    this.input.setVirtualInput(patch);
  }

  public applyLookDelta(deltaX: number, deltaY: number): void {
    if (this.screenState === 'armory') {
      this.armoryYaw += deltaX * 0.008;
      this.armoryPitch = THREE.MathUtils.clamp(this.armoryPitch + deltaY * 0.006, -0.7, 0.7);
      return;
    }
    if (this.screenState !== 'playing') return;
    const adsScale = this.input.mouseAdsDown || this.input.virtualInput.ads ? 0.58 : 1.0;
    const sens = 0.0022 * this.settings.sensitivity * adsScale;
    this.yaw -= deltaX * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch - deltaY * sens, -1.45, 1.45);
  }

  private renderWithShadowBudget(): void {
    if (this.shadowsEnabled && this.shadowUpdateInterval > 1) {
      this.shadowFrameCounter = (this.shadowFrameCounter + 1) % this.shadowUpdateInterval;
      if (this.shadowFrameCounter === 0) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    }
    this.renderer.render(this.scene, this.camera);
  }

  private tickLoop = (): void => {
    if (this.destroyed || !this.loopActive) return;

    if (!this.isSoftwareGl) {
      this.frameId = requestAnimationFrame(this.tickLoop);
    }

    const now = performance.now();
    const elapsedMs = now - this.lastTimeMs;
    const minIntervalMs = getEffectiveFrameIntervalMs(
      this.screenState,
      this.settings.fpsLimit,
      this.isSoftwareGl
    );
    if (!this.isSoftwareGl && elapsedMs < minIntervalMs) {
      return;
    }

    const dt = Math.min(0.05, Math.max(0.001, elapsedMs / 1000));
    this.lastTimeMs = now;

    this.updateFrame(dt);
    this.renderWithShadowBudget();

    if (this.isSoftwareGl) {
      waitForSoftwareGlFrame(
        this.renderer,
        () => this.destroyed || !this.loopActive,
        (id) => {
          this.frameId = id;
        },
        this.tickLoop
      );
    }
  };

  private syncLoopState(): void {
    const shouldRun =
      !this.destroyed &&
      shouldRunRenderLoop(this.screenState, this.pageHidden, this.appSuspended);

    if (shouldRun && !this.loopActive) {
      this.loopActive = true;
      this.lastTimeMs = performance.now() - 40;
      if (this.isSoftwareGl) {
        this.frameId = window.setTimeout(this.tickLoop, 16);
      } else {
        this.frameId = requestAnimationFrame(this.tickLoop);
      }
    } else if (!shouldRun && this.loopActive) {
      this.loopActive = false;
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.frameId);
    }
  }

  private updateFrame(dt: number): void {
    if (this.screenState === 'title' || this.screenState === 'match-setup') {
      this.skyAtmosphere.update(dt);
      this.vfx.updateAtmosphere(dt);
      this.flyoverTime += dt * 0.16;
      const r = 24;
      this.camera.position.set(
        Math.sin(this.flyoverTime) * r,
        8.5 + Math.sin(this.flyoverTime * 1.4) * 1.8,
        Math.cos(this.flyoverTime) * r
      );
      this.camera.lookAt(0, 2.2, 0);
      return;
    }

    if (this.screenState === 'armory') {
      this.skyAtmosphere.update(dt);
      this.vfx.updateAtmosphere(dt);
      this.camera.position.set(0, 6.2, 18.0);
      this.camera.lookAt(0, 5.8, 16.5);
      this.armoryRig.position.set(0.04, 5.95, 16.82);
      this.armoryRig.rotation.set(this.armoryPitch, this.armoryYaw, 0);
      this.armoryYaw += dt * 0.14;

      const activeArmoryRig = this.armoryWeaponRigs[this.armorySelectedWeapon];
      if (activeArmoryRig) {
        activeArmoryRig.mixer.update(dt);
        if (this.armoryFlashTimer > 0) {
          this.armoryFlashTimer -= dt;
          if (this.armoryFlashTimer <= 0) {
            activeArmoryRig.muzzleFlashGroup.visible = false;
            this.muzzleLight.intensity = 0;
          }
        }
      }
      this.stepCasingsVisual(dt);
      return;
    }

    if (this.screenState !== 'playing') {
      return;
    }

    this.skyAtmosphere.update(dt);
    this.vfx.updateAtmosphere(dt);

    if (!this.world || !this.luaRuntime || !this.assets) return;

    // 1. Procesar entradas de movimiento
    const { moveFwd, moveRight, sprint } = this.input.readMovementAxes();
    const jump = this.input.virtualInput.jumpQueued;
    this.input.virtualInput.jumpQueued = false;

    if (this.input.virtualInput.switchWeaponQueued) {
      this.switchWeapon(this.input.virtualInput.switchWeaponQueued);
      this.input.virtualInput.switchWeaponQueued = null;
    }

    const effectivePitch = THREE.MathUtils.clamp(this.pitch + this.recoilPitch, -1.46, 1.46);
    const effectiveYaw = this.yaw + this.recoilYaw;
    this.world.set_player_look(effectiveYaw, effectivePitch);

    const wasAlive = this.world.player_alive();
    this.world.step_player(moveFwd, moveRight, sprint, jump, dt);
    this.world.step_simulation(dt);
    const playerAlive = this.world.player_alive();

    if (wasAlive && !playerAlive) {
      this.reloading = false;
      this.reloadTimer = 0;
      this.adsBlend = 0;
    }

    if (!wasAlive && playerAlive) {
      // Al reaparecer, restaurar vista, altura y munición completa de todas las armas
      this.playerY = 0;
      this.playerVy = 0;
      this.playerGrounded = true;
      this.yaw = 0;
      this.pitch = 0;
      this.recoilPitch = 0;
      this.recoilYaw = 0;
      this.recoilBloom = 0;
      this.fireCooldown = 0;
      this.reloading = false;
      this.reloadTimer = 0;
      this.adsBlend = 0;
      this.ammoState = createFullAmmoState(this.luaRuntime.weapons);
      const respawnRig = this.weaponRigs[this.activeWeaponId];
      if (respawnRig) {
        respawnRig.clips['Reload']?.stop();
        respawnRig.clips['Draw']?.reset().play();
      }
      this.emitHudSnapshot();
    }

    this.recoilPitch = THREE.MathUtils.damp(this.recoilPitch, 0, 12, dt);
    this.recoilYaw = THREE.MathUtils.damp(this.recoilYaw, 0, 12, dt);
    this.recoilBloom = THREE.MathUtils.damp(this.recoilBloom, 0, 10, dt);

    const isMoving = Math.abs(moveFwd) > 0.1 || Math.abs(moveRight) > 0.1;

    // 2. Actualizar posición vertical sobre rampas/plataformas y cámara en primera persona
    const px = this.world.player_x();
    const pz = this.world.player_z();

    if (playerAlive) {
      const climbStep = resolveVerticalClimbStep(
        this.walkableSurfaces,
        px,
        this.playerY,
        this.playerVy,
        pz,
        jump,
        this.playerGrounded,
        dt
      );
      this.playerY = climbStep.y;
      this.playerVy = climbStep.vy;
      this.playerGrounded = climbStep.grounded;

      const wasmSync = this.world as unknown as { sync_player_elevation?: (y: number) => void };
      if (typeof wasmSync.sync_player_elevation === 'function') {
        wasmSync.sync_player_elevation(this.playerY);
      }
    }
    const py = this.playerY;

    if (playerAlive && isMoving && this.playerGrounded) {
      const speedMult = sprint && moveFwd > 0.2 ? 12.5 : 8.5;
      this.walkBobPhase += dt * speedMult;
      this.stepAccum += dt * (sprint ? 2.8 : 2.0);
      if (this.stepAccum >= 1) {
        this.stepAccum -= 1;
        soundEngine.playFootstep();
      }
    }

    const bobY = playerAlive && isMoving ? Math.sin(this.walkBobPhase * 2) * 0.032 : 0;
    this.camera.position.set(px, py + 1.54 + bobY, pz);
    _eulerA.set(effectivePitch, effectiveYaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(_eulerA);

    // 3. Arma, ADS, Recarga y Disparo
    const spec = this.luaRuntime.weapons[this.activeWeaponId];
    const rig = this.weaponRigs[this.activeWeaponId];
    const wantsAds =
      (this.input.mouseAdsDown || this.input.virtualInput.ads) && !this.reloading && playerAlive;
    this.adsBlend = THREE.MathUtils.damp(this.adsBlend, wantsAds ? 1 : 0, 15, dt);

    const targetFov = THREE.MathUtils.lerp(this.settings.fov, spec.adsFov, this.adsBlend);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    if (rig && playerAlive) {
      this.weaponAnchor.visible = true;
      const hipPos =
        this.activeWeaponId === 'ak47'
          ? _vecA.set(0.2, -0.165, -0.35)
          : _vecA.set(0.18, -0.155, -0.32);
      const adsPos =
        this.activeWeaponId === 'ak47'
          ? _vecB.set(0.0, -0.105, -0.26)
          : _vecB.set(0.0, -0.095, -0.26);
      const swayX = Math.cos(this.walkBobPhase) * 0.009 * (1 - this.adsBlend * 0.7);
      const swayY = Math.abs(Math.sin(this.walkBobPhase)) * 0.008 * (1 - this.adsBlend * 0.7);

      this.weaponAnchor.position.set(
        THREE.MathUtils.lerp(hipPos.x, adsPos.x, this.adsBlend) + (isMoving ? swayX : 0),
        THREE.MathUtils.lerp(hipPos.y, adsPos.y, this.adsBlend) - (isMoving ? swayY : 0),
        THREE.MathUtils.lerp(hipPos.z, adsPos.z, this.adsBlend)
      );
      rig.mixer.update(dt);

      if (this.muzzleFlashTimer > 0) {
        this.muzzleFlashTimer -= dt;
        if (this.muzzleFlashTimer <= 0) {
          rig.muzzleFlashGroup.visible = false;
          this.muzzleLight.intensity = 0;
        }
      }
    } else {
      this.weaponAnchor.visible = false;
    }

    if (this.input.virtualInput.reloadQueued) {
      this.input.virtualInput.reloadQueued = false;
      this.tryStartReload(spec, rig);
    }

    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloading = false;
        this.ammoState[this.activeWeaponId] = applyReloadComplete(
          this.ammoState[this.activeWeaponId],
          spec.magSize
        );
      }
    }

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    const wantsFire = (this.input.mouseFireDown || this.input.virtualInput.firing) && playerAlive;
    if (wantsFire && !this.reloading && this.fireCooldown <= 0) {
      const ammo = this.ammoState[this.activeWeaponId];
      const consumed = consumeAmmo(ammo);
      if (consumed.fired) {
        this.ammoState[this.activeWeaponId] = consumed.next;
        this.executePlayerShot(spec, rig, isMoving, wantsAds);
        this.fireCooldown = 60 / spec.rpm;
      } else {
        this.tryStartReload(spec, rig);
      }
    }

    // 4. Sincronizar bots, eventos de combate y casquillos desde Rust WASM
    const botData = this.world.get_bot_data();
    const events = this.world.get_events();
    const diffProfile = getBotDifficultyProfile(
      this.settings.botDifficulty,
      this.luaRuntime.matchRules.botAccuracy
    );
    this.botVisuals.syncFromWasm(
      botData,
      dt,
      this.assets,
      this.shadowsEnabled,
      diffProfile.turnSpeedRad
    );
    this.botVisuals.processEvents(events, botData, px, pz, effectiveYaw, playerAlive, {
      onPlayerHurt: (flash) => {
        this.damageFlash = flash;
      },
      onKillFeed: (killer, victim, weapon, team, headshot) => {
        this.nextKillId = pushKillFeedEntry(
          this.killFeed,
          this.nextKillId,
          killer,
          victim,
          weapon,
          team,
          headshot
        );
      },
    });
    this.stepCasingsVisual(dt);

    if (this.world.match_over()) {
      this.emitHudSnapshot();
      this.setScreenState('gameover');
      return;
    }

    this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - dt);
    if (this.hitmarkerTimer === 0) this.hitmarkerKind = 'none';
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);

    // Emitir snapshot HUD hacia React a ~12Hz
    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.083) {
      this.hudEmitTimer = 0;
      this.emitHudSnapshot();
    }
  }

  private tryStartReload(spec: WeaponSpec, rig?: WeaponInstanceRig): void {
    const ammo = this.ammoState[this.activeWeaponId];
    if (!canStartReload(ammo, spec.magSize, this.reloading)) return;
    this.reloading = true;
    this.reloadTimer = spec.reloadDuration;
    this.adsBlend = 0;
    if (rig?.clips['Reload']) {
      rig.clips['Reload'].reset().play();
    }
    soundEngine.playReloadSequence(this.activeWeaponId);
  }

  private executePlayerShot(
    spec: WeaponSpec,
    rig: WeaponInstanceRig | undefined,
    isMoving: boolean,
    isAds: boolean
  ): void {
    if (!this.world || !this.luaRuntime) return;
    this.shotsFired += 1;

    const spread = computeWeaponSpread(spec, isMoving, isAds, this.recoilBloom);
    const effectiveYaw = this.yaw + this.recoilYaw;
    const effectivePitch = THREE.MathUtils.clamp(this.pitch + this.recoilPitch, -1.46, 1.46);
    const wasmHasElevation =
      typeof (this.world as unknown as { sync_player_elevation?: unknown }).sync_player_elevation ===
      'function';

    let compensatedPitch: number | null = null;
    if (!wasmHasElevation && this.playerY > 0.14) {
      compensatedPitch = computeCompensatedElevatedShotPitch(
        this.world.player_x(),
        this.playerY,
        this.world.player_z(),
        effectiveYaw,
        effectivePitch,
        this.activeColliders,
        this.walkableSurfaces,
        this.world.get_bot_data()
      );
      if (compensatedPitch !== null) {
        this.world.set_player_look(effectiveYaw, compensatedPitch);
      }
    }

    const res = this.world.fire_player_shot(spread, spec.damage, spec.headshotMultiplier);
    if (compensatedPitch !== null) {
      this.world.set_player_look(effectiveYaw, effectivePitch);
    }

    const hitType = res[0];
    const hx = res[1];
    const hy = res[2];
    const hz = res[3];
    const killedBotId = Math.round(res[7]);

    this.recoilPitch += spec.recoilPitch * (isAds ? 0.65 : 1.0);
    this.recoilYaw += (Math.random() - 0.5) * spec.recoilYaw * 2;
    this.recoilBloom = Math.min(0.045, this.recoilBloom + 0.0075);

    soundEngine.playGunshot(spec.soundProfile, 0);

    if (rig) {
      rig.clips['Fire']?.reset().play();

      this.muzzleFlashTimer = 0.055;
      rig.muzzleFlashGroup.visible = true;
      rig.muzzleFlashGroup.rotation.z = Math.random() * Math.PI * 2;

      rig.muzzlePoint.getWorldPosition(_vecA);
      this.muzzleLight.position.copy(_vecA);
      this.muzzleLight.intensity = 5.0;
      if (hitType > 0) {
        this.vfx.spawnTracer(_vecA.x, _vecA.y, _vecA.z, hx, hy, hz);
        this.vfx.spawnImpactBurst(hx, hy, hz, hitType >= 2 ? 0xef4444 : 0xd6c7b2);
      }

      rig.ejectionPort.getWorldPosition(_vecB);
      _vecC.set(spec.shellVelocity.x, spec.shellVelocity.y, spec.shellVelocity.z);
      _vecC.applyQuaternion(this.camera.quaternion);
      this.world.spawn_casing(_vecB.x, _vecB.y, _vecB.z, _vecC.x, _vecC.y, _vecC.z);
    }

    if (hitType >= 2) {
      this.shotsHit += 1;
      const isHead = hitType === 3;
      this.hitmarkerKind = isHead ? 'head' : 'body';
      this.hitmarkerTimer = 0.18;
      soundEngine.playHitmarker(isHead);

      if (killedBotId > 0) {
        triggerTacticalVibration(isHead ? [18, 22, 32] : 20);
        this.nextKillId = pushKillFeedEntry(
          this.killFeed,
          this.nextKillId,
          'TÚ',
          `Hostil #${killedBotId}`,
          spec.name,
          'ally',
          isHead
        );
      }
    }
  }

  private stepCasingsVisual(dt: number): void {
    if (!this.world) return;
    if (this.screenState === 'armory') {
      this.world.step_simulation(dt);
    }
    this.vfx.syncCasings(this.world.get_casing_data());
  }

  private emitHudSnapshot(): void {
    if (!this.world || !this.luaRuntime) return;
    const spec = this.luaRuntime.weapons[this.activeWeaponId];
    const botData = this.world.get_bot_data();
    const blips: MinimapBlip[] = [];
    for (let i = 0; i + 7 < botData.length; i += 8) {
      blips.push({
        x: botData[i + 2],
        z: botData[i + 4],
        team: Math.round(botData[i + 1]) === 1 ? 'hostile' : 'ally',
        alive: botData[i + 7] >= 0,
      });
    }

    const now = performance.now();
    this.killFeed = this.killFeed.filter((k) => now - k.timestamp < 5500);

    const kills = this.world.player_kills();
    const deaths = this.world.player_deaths();
    const headshots = this.world.player_headshots();
    const wTeam = this.world.winner_team();

    this.onHudUpdate({
      hp: Math.round(this.world.player_hp()),
      maxHp: 100,
      alive: this.world.player_alive(),
      respawnRemaining: Math.max(0, this.world.player_respawn()),
      activeWeapon: this.activeWeaponId,
      weapons: {
        ak47: { ...this.ammoState.ak47 },
        glock18: { ...this.ammoState.glock18 },
      },
      reloading: this.reloading,
      reloadProgress: this.reloading ? 1 - Math.max(0, this.reloadTimer / spec.reloadDuration) : 0,
      ads: this.adsBlend > 0.35,
      crosshairSpread: computeWeaponSpread(spec, false, this.adsBlend > 0.5, this.recoilBloom),
      hitmarkerKind: this.hitmarkerKind,
      damageFlash: this.damageFlash,
      alliedScore: this.world.allied_score(),
      hostileScore: this.world.hostile_score(),
      targetScore: this.settings.targetScore,
      matchTime: this.world.match_time(),
      kills,
      deaths,
      headshots,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      playerX: this.world.player_x(),
      playerZ: this.world.player_z(),
      playerYaw: this.yaw,
      blips,
      killFeed: [...this.killFeed],
      pointerLocked: this.input.pointerLocked,
      winnerTeam: wTeam === 0 ? 'ally' : wTeam === 1 ? 'hostile' : null,
      matchRating: this.luaRuntime.computeMatchRating(kills, deaths, headshots),
    });
  }

  public dispose(): void {
    this.destroyed = true;
    this.loopActive = false;
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    void releaseCombatDisplayLock();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.input.dispose();
    this.skyAtmosphere.dispose();
    this.vfx.dispose();
    this.luaRuntime?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.mountEl) {
      this.mountEl.removeChild(this.renderer.domElement);
    }
  }
}
