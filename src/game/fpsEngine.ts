/**
 * Motor 3D principal del FPS táctico (Three.js + Rust WebAssembly + Blender GLB + Lua 5.5).
 *
 * Actúa como orquestador ligero coordinando los módulos especializados en `src/game/engine/`:
 * - `rendererSetup.ts`: WebGLRenderer, detección Software WebGL, RoomEnvironment PBR y perfiles gráficos.
 * - `vfxPool.ts`: trazadoras balísticas, chispas de impacto, casquillos físicos y fogonazos Zero-GC.
 * - `weaponRigManager.ts`: viewmodels extensibles en primera persona y vitrina de Armería.
 * - `botVisualSync.ts`: skins de soldados, posturas Crouch/Prone/StandUp y eventos WASM.
 * - `inputController.ts`: teclado, ratón, rueda, PointerLock, posturas y entrada virtual táctil.
 */

import * as THREE from 'three';
import initWasm, { TacticalWorld } from '../wasm/pkg/tactical_core.js';
import collidersData from './metropolitanoColliders.json';
import {
  loadAllBlenderAssets,
  loadTrincherasMapAsset,
  type BlenderAssetBundle,
} from './blenderAssetLoader';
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
  GameMode,
  GameSettings,
  HudSnapshot,
  KillFeedItem,
  LoadProgressState,
  MinimapBlip,
  PlayerStance,
  ScreenState,
  SectorId,
  SectorState,
  VirtualInputState,
  WalkableSurface,
  WeaponAmmoState,
  WeaponHudMeta,
} from './types';
import { soundEngine } from '../audio/soundEngine';
import { getActiveAlphaRawOverrides, hydrateAlphaRawFromNativeDisk } from './alphaRawUpdater';
import {
  hydrateAlphaReleaseFromDisk,
  loadActiveAlphaReleaseBinary,
  loadActiveAlphaReleaseText,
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
import {
  enhanceMapPbrVisuals,
  enhanceTrincherasPbrVisuals,
} from './engine/pbrMaterialEnhancer';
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
import { InstancedConquestVisuals } from './engine/instancedBotRenderer';
import {
  TRINCHERAS_COLLIDERS,
  TRINCHERAS_SURFACES,
} from './trincherasLayout';
import {
  TrenchWarfareSimulation,
  resolveHorizontalWorldCollisions,
  resolveTrenchVerticalStep,
} from './trenchWarfareEngine';

// Objetos scratch pre-asignados para cero recolección de basura (Zero-GC) en el bucle de render
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _eulerA = new THREE.Euler(0, 0, 0, 'YXZ');

const STANCE_EYE_HEIGHT: Record<PlayerStance, number> = {
  stand: 1.54,
  crouch: 0.98,
  prone: 0.42,
};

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
  private maxAnisotropy = 4;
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
  private alphaReleaseCollidersJson: string | null = null;

  // Escena del mapa y armas en primera persona / Armería
  private mapRoot: THREE.Object3D | null = null;
  private trincherasRoot: THREE.Object3D | null = null;
  private higginsRamps: THREE.Object3D[] = [];
  private activeColliders: ColliderBox[] = [];
  private walkableSurfaces: WalkableSurface[] = [];
  private weaponAnchor = new THREE.Group();
  private weaponRigs: Record<WeaponId, WeaponInstanceRig> = {};
  private activeWeaponId: WeaponId = 'ak47';
  private activeMode: GameMode = 'skirmish';
  private activeWeaponOrder: WeaponId[] = ['ak47', 'mp40', 'awm', 'glock18', 'mg42'];

  // Simulación y renderizado instanciado para Guerra de Trincheras 64 vs 64
  private conquestSim = new TrenchWarfareSimulation();
  private conquestVisuals: InstancedConquestVisuals | null = null;
  private conquestPlayerX = 0;
  private conquestPlayerZ = 60;
  private conquestPlayerHp = 100;
  private conquestPlayerAlive = true;
  private conquestRespawnRemaining = 0;
  private conquestKills = 0;
  private conquestDeaths = 0;
  private conquestHeadshots = 0;
  private conquestAudioBudgetTimer = 0;
  private conquestAudioPlayedCount = 0;

  // Máquina de estados de enfunde y desenfunde
  private switchPhase: 'idle' | 'holster' | 'draw' = 'idle';
  private switchTimer = 0;
  private switchDuration = 0.25;
  private pendingWeaponId: WeaponId | null = null;

  private armoryRig: THREE.Group = new THREE.Group();
  private armoryWeaponRigs: Record<WeaponId, WeaponInstanceRig> = {};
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

  // Estado de combate, postura y movimiento vertical del jugador
  private playerY = 0;
  private playerVy = 0;
  private playerGrounded = true;
  private stance: PlayerStance = 'stand';
  private currentEyeHeight = 1.54;
  private stanceAnimImpulse = 0;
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
    mp40: { mag: 32, reserve: 160 },
    awm: { mag: 5, reserve: 25 },
    glock18: { mag: 20, reserve: 120 },
    mg42: { mag: 100, reserve: 300 },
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
    this.maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    this.camera.add(this.weaponAnchor);
    this.weaponAnchor.visible = false;
    this.armoryRig.visible = false;
    this.scene.add(this.armoryRig);

    this.vfx = new VfxPoolManager(this.scene);
    this.botVisuals = new BotVisualManager(this.scene, this.vfx);
    this.input = new FpsInputController({
      getScreenState: () => this.screenState,
      getActiveWeaponId: () => this.pendingWeaponId ?? this.activeWeaponId,
      getWeaponOrder: () => this.activeWeaponOrder,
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
   * Inicializa Rust WASM, Lua 5.5 VM, muestras de audio y modelos .glb extensibles.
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
        detailLabel: 'Evaluando arsenal extensible y cargando muestras .ogg...',
      });
      const [luaRuntime, alphaCollidersText] = await Promise.all([
        initLuaRuntime(),
        loadActiveAlphaReleaseText('config/metropolitanoColliders.json'),
        soundEngine.preloadSounds(),
      ]);
      this.luaRuntime = luaRuntime;
      this.alphaReleaseCollidersJson = alphaCollidersText;

      const defaultWeapon = luaRuntime.weaponOrder[0] ?? 'ak47';
      this.activeWeaponOrder = [...luaRuntime.weaponOrder];
      this.activeWeaponId = defaultWeapon;
      this.armorySelectedWeapon = defaultWeapon;
      this.ammoState = createFullAmmoState(luaRuntime.weapons);

      this.assets = await loadAllBlenderAssets(luaRuntime.weapons, (frac, label) => {
        this.onLoadProgress({
          percent: Math.round(28 + frac * 62),
          stageLabel: 'Cargando Assets 3D (.glb)',
          detailLabel: label,
        });
      });

      this.onLoadProgress({
        percent: 93,
        stageLabel: 'Sincronizando mapa Metropolitano y Viewmodels',
        detailLabel: 'Construyendo colisionadores AABB, skins tácticas y animaciones NLA...',
      });

      const maxAniso = this.maxAnisotropy;
      this.buildMapAndWorld(maxAniso);
      this.weaponRigs = buildFirstPersonWeaponRigs(
        this.assets,
        luaRuntime.weapons,
        this.weaponAnchor,
        this.vfx,
        maxAniso
      );
      this.vfx.initShellCasingPool(this.assets.shellCasing.scene);
      this.armoryWeaponRigs = buildArmoryShowcaseRigs(
        this.assets,
        luaRuntime.weapons,
        this.armoryRig,
        this.vfx,
        maxAniso
      );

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
    const rawOverride = getActiveAlphaRawOverrides()?.collidersJson ?? this.alphaReleaseCollidersJson;
    if (rawOverride) {
      try {
        const parsed = JSON.parse(rawOverride) as ColliderBox[];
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

  public async ensureConquestMapLoaded(): Promise<void> {
    if (!this.assets || !this.luaRuntime) {
      await this.initializeCoreAssets();
    }
    if (!this.assets || !this.luaRuntime) return;

    if (!this.trincherasRoot) {
      const mapUrl = this.luaRuntime.matchRules.conquestMapModelUrl ?? '/models/trincheras.glb';
      this.onLoadProgress({
        percent: 12,
        stageLabel: 'Cargando Guerra de Trincheras (64 vs 64)',
        detailLabel: 'Descargando mapa detallado (.glb), lanchas Higgins y casas fortificadas...',
      });
      const gltf = await loadTrincherasMapAsset(mapUrl, (frac, label) => {
        this.onLoadProgress({
          percent: Math.round(14 + frac * 70),
          stageLabel: 'Cargando Campo de Batalla 64 vs 64',
          detailLabel: label,
        });
      });
      this.assets.trincheras = gltf;
      this.trincherasRoot = gltf.scene;
      enhanceTrincherasPbrVisuals(this.trincherasRoot, this.maxAnisotropy);
      this.higginsRamps = [];
      this.trincherasRoot.traverse((obj) => {
        if (obj.name.startsWith('HigginsRamp_')) {
          this.higginsRamps.push(obj);
        }
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.receiveShadow = true;
          mesh.castShadow =
            mesh.name !== 'OceanWater' &&
            mesh.name !== 'BeachSand' &&
            mesh.name !== 'BattlefieldMud' &&
            mesh.name !== 'BattlefieldGrass';
        }
      });
      this.trincherasRoot.visible = false;
      this.scene.add(this.trincherasRoot);
      this.trincherasRoot.updateMatrixWorld(true);
    } else {
      this.onLoadProgress({
        percent: 68,
        stageLabel: 'Preparando Despliegue 64 vs 64',
        detailLabel: 'Inicializando batallones aliados, hostiles y sectores...',
      });
    }

    if (!this.conquestVisuals) {
      this.conquestVisuals = new InstancedConquestVisuals(this.maxAnisotropy, this.shadowsEnabled);
      this.conquestVisuals.group.visible = false;
      this.scene.add(this.conquestVisuals.group);
    }

    this.onLoadProgress({
      percent: 94,
      stageLabel: 'Desplegando 128 Combatientes y Banderas',
      detailLabel: 'Asignando pelotones, armamento diverso y lanchas de desembarco...',
    });

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.onLoadProgress({
      percent: 100,
      stageLabel: 'Frente de Trincheras Listo',
      detailLabel: 'Asignando bando táctico...',
    });
  }

  public selectConquestSpawnSector(sectorId: SectorId): boolean {
    if (this.activeMode !== 'conquest64' || !this.luaRuntime) return false;
    const pt = this.conquestSim.tryPlayerSpawnAtSector(sectorId);
    if (!pt) return false;

    this.conquestPlayerX = pt.x;
    this.playerY = pt.y;
    this.conquestPlayerZ = pt.z;
    this.playerVy = 0;
    this.playerGrounded = true;
    this.conquestPlayerHp = 100;
    this.conquestPlayerAlive = true;
    this.conquestRespawnRemaining = 0;
    this.stance = 'stand';
    this.currentEyeHeight = STANCE_EYE_HEIGHT.stand;
    this.stanceAnimImpulse = 0;
    this.yaw = pt.yaw;
    this.pitch = 0;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.recoilBloom = 0;
    this.fireCooldown = 0;
    this.reloading = false;
    this.reloadTimer = 0;
    this.adsBlend = 0;
    this.ammoState = createFullAmmoState(this.luaRuntime.weapons);
    const primary = this.activeWeaponOrder[0] ?? 'ak47';
    this.switchWeapon(primary, true);
    soundEngine.playUiClick(true);
    this.emitHudSnapshot();
    return true;
  }

  public startNewMatch(): void {
    if (!this.world || !this.luaRuntime) return;
    const rules = this.luaRuntime.matchRules;
    this.activeMode = this.settings.gameMode === 'conquest64' ? 'conquest64' : 'skirmish';

    this.playerY = 0;
    this.playerVy = 0;
    this.playerGrounded = true;
    this.stance = 'stand';
    this.currentEyeHeight = STANCE_EYE_HEIGHT.stand;
    this.stanceAnimImpulse = 0;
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

    if (this.activeMode === 'conquest64') {
      if (this.mapRoot) this.mapRoot.visible = false;
      if (this.trincherasRoot) this.trincherasRoot.visible = true;
      this.botVisuals.clearAll();
      if (this.conquestVisuals) this.conquestVisuals.group.visible = true;

      // Máximo 1 arma principal seleccionada + Glock 18 secundaria obligatoria
      const chosenPrimary =
        this.settings.conquestPrimaryWeapon &&
        this.settings.conquestPrimaryWeapon !== 'glock18' &&
        this.luaRuntime.weapons[this.settings.conquestPrimaryWeapon]
          ? this.settings.conquestPrimaryWeapon
          : 'ak47';
      this.activeWeaponOrder = this.luaRuntime.weapons.glock18
        ? [chosenPrimary, 'glock18']
        : [chosenPrimary];

      const teamSize = rules.conquestTeamSize ?? 64;
      const prepSeconds = rules.conquestPrepSeconds ?? 10;
      const maxScore = rules.conquestMaxScore ?? 6000;
      const pointsPerKill = rules.conquestPointsPerKill ?? 5;
      const flagPointIntervalSec = rules.conquestFlagPointIntervalSec ?? 7;
      const init = this.conquestSim.resetMatch(
        this.luaRuntime.weapons,
        this.settings.botDifficulty,
        rules.botAccuracy,
        teamSize,
        prepSeconds,
        maxScore,
        pointsPerKill,
        flagPointIntervalSec
      );

      this.conquestVisuals?.initSectorFlags(this.conquestSim.sectors);
      for (const ramp of this.higginsRamps) {
        ramp.rotation.x = 0.08;
      }

      this.conquestPlayerX = init.initialSpawn.x;
      this.playerY = init.initialSpawn.y;
      this.conquestPlayerZ = init.initialSpawn.z;
      this.yaw = init.initialSpawn.yaw;
      this.conquestPlayerHp = 100;
      this.conquestPlayerAlive = !init.awaitingSpawnSelect;
      this.conquestRespawnRemaining = 0;
      this.conquestKills = 0;
      this.conquestDeaths = 0;
      this.conquestHeadshots = 0;

      this.switchWeapon(chosenPrimary, true);
      this.setScreenState('playing');
      this.emitHudSnapshot();
      return;
    }

    // Modo Clásico Metropolitano
    if (this.mapRoot) this.mapRoot.visible = true;
    if (this.trincherasRoot) this.trincherasRoot.visible = false;
    if (this.conquestVisuals) this.conquestVisuals.group.visible = false;
    this.activeWeaponOrder = [...this.luaRuntime.weaponOrder];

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

    const primaryWeapon = this.activeWeaponOrder[0] ?? 'ak47';
    this.switchWeapon(primaryWeapon, true);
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
    if (!this.armoryWeaponRigs[id]) return;
    this.armorySelectedWeapon = id;
    for (const [key, rig] of Object.entries(this.armoryWeaponRigs)) {
      rig.group.visible = key === id;
    }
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
    const spec = this.luaRuntime?.weapons[this.armorySelectedWeapon];
    if (!rig || !spec) return;
    const reloadAction = rig.clips['Reload'];
    if (reloadAction) {
      reloadAction.reset().play();
      soundEngine.playReloadSequence(this.armorySelectedWeapon, spec.soundProfile);
    }
  }

  private setWeaponGroupVisibility(targetId: WeaponId): void {
    for (const [key, rig] of Object.entries(this.weaponRigs)) {
      rig.group.visible = key === targetId;
    }
  }

  private startDrawAnimationForActiveWeapon(silent: boolean): void {
    const spec = this.luaRuntime?.weapons[this.activeWeaponId];
    const rig = this.weaponRigs[this.activeWeaponId];
    const drawDur = Math.max(0.14, spec?.drawTime ?? 0.35);

    this.setWeaponGroupVisibility(this.activeWeaponId);
    this.switchPhase = 'draw';
    this.switchDuration = drawDur;
    this.switchTimer = drawDur;

    if (rig) {
      rig.clips['Holster']?.stop();
      rig.clips['Reload']?.stop();
      const drawAction = rig.clips['Draw'];
      if (drawAction) {
        drawAction.reset().play();
      }
    }
    if (!silent) {
      soundEngine.playWeaponSwitch(this.activeWeaponId, 'draw', spec?.soundProfile);
    }
  }

  public switchWeapon(id: WeaponId, silent = false): void {
    if (!this.luaRuntime?.weapons[id]) return;
    if (!this.activeWeaponOrder.includes(id)) return;

    if (silent) {
      this.pendingWeaponId = null;
      this.activeWeaponId = id;
      this.reloading = false;
      this.reloadTimer = 0;
      this.adsBlend = 0;
      this.startDrawAnimationForActiveWeapon(true);
      return;
    }

    if (this.switchPhase === 'holster' && this.pendingWeaponId === id) return;
    if (this.switchPhase !== 'holster' && this.activeWeaponId === id) return;

    this.reloading = false;
    this.reloadTimer = 0;
    this.adsBlend = 0;
    this.pendingWeaponId = id;

    const currentSpec = this.luaRuntime.weapons[this.activeWeaponId];
    const currentRig = this.weaponRigs[this.activeWeaponId];
    const holsterDur = Math.max(0.12, currentSpec?.holsterTime ?? 0.22);

    this.switchPhase = 'holster';
    this.switchDuration = holsterDur;
    this.switchTimer = holsterDur;

    if (currentRig) {
      currentRig.clips['Reload']?.stop();
      currentRig.clips['Draw']?.stop();
      currentRig.clips['Fire']?.stop();
      const holsterClip = currentRig.clips['Holster'];
      if (holsterClip) {
        holsterClip.reset().play();
      }
    }
    soundEngine.playWeaponSwitch(this.activeWeaponId, 'holster', currentSpec?.soundProfile);
  }

  private setPlayerStance(next: PlayerStance): void {
    if (this.stance === next) return;
    const prev = this.stance;
    this.stance = next;
    if (next === 'stand') {
      // Impulso sutil hacia arriba/adelante al levantarse desde agachado o cuerpo a tierra
      this.stanceAnimImpulse = prev === 'prone' ? 0.08 : 0.05;
    } else if (next === 'crouch') {
      this.stanceAnimImpulse = prev === 'prone' ? 0.04 : -0.055;
    } else {
      this.stanceAnimImpulse = -0.085;
    }
    soundEngine.playFootstep();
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
    const activeSpec = this.luaRuntime?.weapons[this.activeWeaponId];
    const isAds = this.input.mouseAdsDown || this.input.virtualInput.ads;
    const adsScale = isAds
      ? activeSpec && activeSpec.adsFov <= 35
        ? 0.34
        : 0.58
      : 1.0;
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
      if (this.mapRoot) this.mapRoot.visible = true;
      if (this.trincherasRoot) this.trincherasRoot.visible = false;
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

    if (this.activeMode === 'conquest64') {
      this.updateConquestFrame(dt);
      return;
    }

    // 1. Procesar entradas de movimiento, cambio de arma y postura (agacharse / acostarse / levantarse)
    const rawAxes = this.input.readMovementAxes();
    let jump = this.input.virtualInput.jumpQueued;
    this.input.virtualInput.jumpQueued = false;

    if (this.input.virtualInput.switchWeaponQueued) {
      this.switchWeapon(this.input.virtualInput.switchWeaponQueued);
      this.input.virtualInput.switchWeaponQueued = null;
    }

    if (this.input.virtualInput.stanceRequested) {
      this.setPlayerStance(this.input.virtualInput.stanceRequested);
      this.input.virtualInput.stanceRequested = null;
    }
    if (this.input.virtualInput.crouchToggleQueued) {
      this.input.virtualInput.crouchToggleQueued = false;
      this.setPlayerStance(this.stance === 'crouch' ? 'stand' : 'crouch');
    }
    if (this.input.virtualInput.proneToggleQueued) {
      this.input.virtualInput.proneToggleQueued = false;
      this.setPlayerStance(this.stance === 'prone' ? 'stand' : 'prone');
    }

    // Saltar o esprintar mientras estás agachado/acostado levanta primero al operador (StandUp)
    if (jump && this.stance !== 'stand') {
      this.setPlayerStance('stand');
      jump = false;
    } else if (rawAxes.sprint && rawAxes.moveFwd > 0.25 && this.stance !== 'stand') {
      this.setPlayerStance('stand');
    }

    const stanceMoveScale =
      this.stance === 'prone' ? 0.36 : this.stance === 'crouch' ? 0.62 : 1.0;
    const moveFwd = rawAxes.moveFwd * stanceMoveScale;
    const moveRight = rawAxes.moveRight * stanceMoveScale;
    const sprint = rawAxes.sprint && this.stance === 'stand';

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
      this.switchPhase = 'idle';
      this.pendingWeaponId = null;
    }

    if (!wasAlive && playerAlive) {
      this.playerY = 0;
      this.playerVy = 0;
      this.playerGrounded = true;
      this.stance = 'stand';
      this.currentEyeHeight = STANCE_EYE_HEIGHT.stand;
      this.stanceAnimImpulse = 0;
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
      this.startDrawAnimationForActiveWeapon(true);
      this.emitHudSnapshot();
    }

    // 2. Actualizar transición de Enfunde (Holster) -> Cambio -> Desenfunde (Draw)
    let holsterBlendOffset = 0;
    if (this.switchPhase === 'holster') {
      this.switchTimer -= dt;
      const ratio = 1 - Math.max(0, this.switchTimer / Math.max(0.01, this.switchDuration));
      holsterBlendOffset = ratio;
      if (this.switchTimer <= 0) {
        this.activeWeaponId = this.pendingWeaponId ?? this.activeWeaponId;
        this.pendingWeaponId = null;
        this.startDrawAnimationForActiveWeapon(false);
        holsterBlendOffset = 1;
      }
    } else if (this.switchPhase === 'draw') {
      this.switchTimer -= dt;
      const ratio = Math.max(0, this.switchTimer / Math.max(0.01, this.switchDuration));
      holsterBlendOffset = ratio * 0.65;
      if (this.switchTimer <= 0) {
        this.switchPhase = 'idle';
        holsterBlendOffset = 0;
      }
    }

    this.recoilPitch = THREE.MathUtils.damp(this.recoilPitch, 0, 12, dt);
    this.recoilYaw = THREE.MathUtils.damp(this.recoilYaw, 0, 12, dt);
    this.recoilBloom = THREE.MathUtils.damp(this.recoilBloom, 0, 10, dt);

    const isMoving = Math.abs(moveFwd) > 0.08 || Math.abs(moveRight) > 0.08;

    // 3. Actualizar posición vertical sobre rampas/plataformas, postura y cámara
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

      const wasmSync = this.world as unknown as {
        sync_player_elevation?: (y: number) => void;
        set_player_eye_height?: (eyeH: number) => void;
      };
      if (typeof wasmSync.sync_player_elevation === 'function') {
        wasmSync.sync_player_elevation(this.playerY);
      }
      if (typeof wasmSync.set_player_eye_height === 'function') {
        wasmSync.set_player_eye_height(this.currentEyeHeight);
      }
    }
    const py = this.playerY;

    this.currentEyeHeight = THREE.MathUtils.damp(
      this.currentEyeHeight,
      STANCE_EYE_HEIGHT[this.stance],
      10.5,
      dt
    );
    this.stanceAnimImpulse = THREE.MathUtils.damp(this.stanceAnimImpulse, 0, 9.5, dt);

    if (playerAlive && isMoving && this.playerGrounded) {
      const speedMult =
        this.stance === 'prone'
          ? 4.6
          : this.stance === 'crouch'
            ? 6.4
            : sprint && rawAxes.moveFwd > 0.2
              ? 12.5
              : 8.5;
      this.walkBobPhase += dt * speedMult;
      const stepRate = this.stance === 'prone' ? 1.1 : this.stance === 'crouch' ? 1.45 : sprint ? 2.8 : 2.0;
      this.stepAccum += dt * stepRate;
      if (this.stepAccum >= 1) {
        this.stepAccum -= 1;
        soundEngine.playFootstep();
      }
    }

    const bobAmp = this.stance === 'prone' ? 0.012 : this.stance === 'crouch' ? 0.02 : 0.032;
    const bobY = playerAlive && isMoving ? Math.sin(this.walkBobPhase * 2) * bobAmp : 0;
    this.camera.position.set(px, py + this.currentEyeHeight + this.stanceAnimImpulse + bobY, pz);
    _eulerA.set(effectivePitch, effectiveYaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(_eulerA);

    // 4. Arma actual, ADS, Recarga y Disparo
    const spec = this.luaRuntime.weapons[this.activeWeaponId];
    const rig = this.weaponRigs[this.activeWeaponId];
    const isSwitching = this.switchPhase !== 'idle';
    const wantsAds =
      (this.input.mouseAdsDown || this.input.virtualInput.ads) &&
      !this.reloading &&
      !isSwitching &&
      playerAlive;
    this.adsBlend = THREE.MathUtils.damp(this.adsBlend, wantsAds ? 1 : 0, 15, dt);

    const targetFov = THREE.MathUtils.lerp(this.settings.fov, spec.adsFov, this.adsBlend);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    const usingSniperOverlay = spec.adsFov <= 35 && this.adsBlend > 0.72;

    if (rig && playerAlive) {
      this.weaponAnchor.visible = !usingSniperOverlay;
      _vecA.set(spec.hipPos.x, spec.hipPos.y, spec.hipPos.z);
      _vecB.set(spec.adsPos.x, spec.adsPos.y, spec.adsPos.z);

      const swayScale = 1 - this.adsBlend * 0.75;
      const swayX = Math.cos(this.walkBobPhase) * 0.008 * swayScale;
      const swayY = Math.abs(Math.sin(this.walkBobPhase)) * 0.007 * swayScale;
      const stanceRoll =
        (this.stance === 'prone' ? 0.22 : this.stance === 'crouch' ? 0.09 : 0) * (1 - this.adsBlend);
      const stanceDip =
        (this.stance === 'prone' ? -0.025 : this.stance === 'crouch' ? -0.012 : 0) * (1 - this.adsBlend);

      this.weaponAnchor.position.set(
        THREE.MathUtils.lerp(_vecA.x, _vecB.x, this.adsBlend) +
          (isMoving ? swayX : 0) +
          holsterBlendOffset * 0.05,
        THREE.MathUtils.lerp(_vecA.y, _vecB.y, this.adsBlend) -
          (isMoving ? swayY : 0) +
          stanceDip +
          this.stanceAnimImpulse * 0.35 -
          holsterBlendOffset * 0.19,
        THREE.MathUtils.lerp(_vecA.z, _vecB.z, this.adsBlend) + holsterBlendOffset * 0.06
      );
      this.weaponAnchor.rotation.set(
        -holsterBlendOffset * 0.45 + this.stanceAnimImpulse * 0.75,
        0,
        stanceRoll - holsterBlendOffset * 0.22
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
      if (!isSwitching) {
        this.tryStartReload(spec, rig);
      }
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
    if (wantsFire && !this.reloading && !isSwitching && this.fireCooldown <= 0) {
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

    // 5. Sincronizar bots, eventos de combate y casquillos desde Rust WASM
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
      diffProfile.turnSpeedRad,
      this.maxAnisotropy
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
    soundEngine.playReloadSequence(this.activeWeaponId, spec.soundProfile);
  }

  private executePlayerShot(
    spec: WeaponSpec,
    rig: WeaponInstanceRig | undefined,
    isMoving: boolean,
    isAds: boolean
  ): void {
    if (!this.world || !this.luaRuntime) return;
    this.shotsFired += 1;

    const spread = computeWeaponSpread(spec, isMoving, isAds, this.recoilBloom, this.stance);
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

    const stanceRecoilMult = this.stance === 'prone' ? 0.62 : this.stance === 'crouch' ? 0.8 : 1.0;
    this.recoilPitch += spec.recoilPitch * (isAds ? 0.65 : 1.0) * stanceRecoilMult;
    this.recoilYaw += (Math.random() - 0.5) * spec.recoilYaw * 2 * stanceRecoilMult;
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

  private updateConquestFrame(dt: number): void {
    if (!this.luaRuntime || !this.world) return;

    // 1. Procesar movimiento y postura del jugador si ya está desplegado en tierra/lancha
    const rawAxes = this.input.readMovementAxes();
    let jump = this.input.virtualInput.jumpQueued;
    this.input.virtualInput.jumpQueued = false;

    if (this.input.virtualInput.switchWeaponQueued) {
      this.switchWeapon(this.input.virtualInput.switchWeaponQueued);
      this.input.virtualInput.switchWeaponQueued = null;
    }

    if (this.input.virtualInput.stanceRequested) {
      this.setPlayerStance(this.input.virtualInput.stanceRequested);
      this.input.virtualInput.stanceRequested = null;
    }
    if (this.input.virtualInput.crouchToggleQueued) {
      this.input.virtualInput.crouchToggleQueued = false;
      this.setPlayerStance(this.stance === 'crouch' ? 'stand' : 'crouch');
    }
    if (this.input.virtualInput.proneToggleQueued) {
      this.input.virtualInput.proneToggleQueued = false;
      this.setPlayerStance(this.stance === 'prone' ? 'stand' : 'prone');
    }

    if (jump && this.stance !== 'stand') {
      this.setPlayerStance('stand');
      jump = false;
    } else if (rawAxes.sprint && rawAxes.moveFwd > 0.25 && this.stance !== 'stand') {
      this.setPlayerStance('stand');
    }

    const canControlSoldier = this.conquestPlayerAlive && !this.conquestSim.awaitingSpawnSelect;
    const stanceMoveScale =
      this.stance === 'prone' ? 0.36 : this.stance === 'crouch' ? 0.62 : 1.0;
    const moveFwd = canControlSoldier ? rawAxes.moveFwd * stanceMoveScale : 0;
    const moveRight = canControlSoldier ? rawAxes.moveRight * stanceMoveScale : 0;
    const sprint = canControlSoldier && rawAxes.sprint && this.stance === 'stand';

    // Transición enfunde -> desenfunde
    let holsterBlendOffset = 0;
    if (this.switchPhase === 'holster') {
      this.switchTimer -= dt;
      holsterBlendOffset = 1 - Math.max(0, this.switchTimer / Math.max(0.01, this.switchDuration));
      if (this.switchTimer <= 0) {
        this.activeWeaponId = this.pendingWeaponId ?? this.activeWeaponId;
        this.pendingWeaponId = null;
        this.startDrawAnimationForActiveWeapon(false);
        holsterBlendOffset = 1;
      }
    } else if (this.switchPhase === 'draw') {
      this.switchTimer -= dt;
      holsterBlendOffset = Math.max(0, this.switchTimer / Math.max(0.01, this.switchDuration)) * 0.65;
      if (this.switchTimer <= 0) {
        this.switchPhase = 'idle';
        holsterBlendOffset = 0;
      }
    }

    this.recoilPitch = THREE.MathUtils.damp(this.recoilPitch, 0, 12, dt);
    this.recoilYaw = THREE.MathUtils.damp(this.recoilYaw, 0, 12, dt);
    this.recoilBloom = THREE.MathUtils.damp(this.recoilBloom, 0, 10, dt);

    const isMoving = canControlSoldier && (Math.abs(moveFwd) > 0.08 || Math.abs(moveRight) > 0.08);
    if (canControlSoldier) {
      const baseSpeed = sprint ? 7.6 : 5.3;
      const sinY = Math.sin(this.yaw);
      const cosY = Math.cos(this.yaw);
      const vx = (-sinY * moveFwd + cosY * moveRight) * baseSpeed;
      const vz = (-cosY * moveFwd - sinY * moveRight) * baseSpeed;
      const resolved = resolveHorizontalWorldCollisions(
        this.conquestPlayerX + vx * dt,
        this.playerY,
        this.conquestPlayerZ + vz * dt,
        0.42,
        TRINCHERAS_COLLIDERS
      );
      this.conquestPlayerX = resolved.x;
      this.conquestPlayerZ = resolved.z;

      const vStep = resolveTrenchVerticalStep(
        TRINCHERAS_SURFACES,
        this.conquestPlayerX,
        this.playerY,
        this.playerVy,
        this.conquestPlayerZ,
        jump,
        this.playerGrounded,
        dt
      );
      this.playerY = vStep.y;
      this.playerVy = vStep.vy;
      this.playerGrounded = vStep.grounded;
    } else if (!this.conquestPlayerAlive && this.conquestRespawnRemaining > 0) {
      this.conquestRespawnRemaining = Math.max(0, this.conquestRespawnRemaining - dt);
    }

    this.currentEyeHeight = THREE.MathUtils.damp(
      this.currentEyeHeight,
      STANCE_EYE_HEIGHT[this.stance],
      10.5,
      dt
    );
    this.stanceAnimImpulse = THREE.MathUtils.damp(this.stanceAnimImpulse, 0, 9.5, dt);

    this.conquestSim.syncPlayerState(
      this.conquestPlayerAlive,
      this.conquestPlayerX,
      this.playerY,
      this.conquestPlayerZ,
      this.currentEyeHeight
    );

    // 2. Avanzar simulación de 127 bots, sectores y rampa de lanchas Higgins
    this.conquestAudioBudgetTimer += dt;
    if (this.conquestAudioBudgetTimer >= 0.25) {
      this.conquestAudioBudgetTimer = 0;
      this.conquestAudioPlayedCount = 0;
    }

    this.conquestSim.step(dt, {
      onBotShot: (weaponId, ox, oy, oz, tx, ty, tz) => {
        const dx = ox - this.conquestPlayerX;
        const dz = oz - this.conquestPlayerZ;
        const dist = Math.hypot(dx, dz);
        if (dist < 85) {
          this.vfx.spawnTracer(ox, oy, oz, tx, ty, tz);
        }
        if (canControlSoldier && dist < 46 && this.conquestAudioPlayedCount < 5) {
          this.conquestAudioPlayedCount++;
          const wSpec = this.luaRuntime?.weapons[weaponId];
          const rx = Math.cos(this.yaw);
          const rz = -Math.sin(this.yaw);
          const pan = dist > 1 ? Math.max(-1, Math.min(1, (dx * rx + dz * rz) / dist)) : 0;
          soundEngine.playGunshot(wSpec?.soundProfile ?? 'rifle_762', dist, pan);
        }
      },
      onPlayerDamaged: (amount) => {
        if (!this.conquestPlayerAlive) return;
        this.conquestPlayerHp = Math.max(0, this.conquestPlayerHp - amount);
        this.damageFlash = 0.85;
        soundEngine.playPlayerHurt();
        triggerTacticalVibration(28);
        if (this.conquestPlayerHp <= 0) {
          this.conquestPlayerAlive = false;
          this.conquestDeaths += 1;
          this.conquestRespawnRemaining = 4.0;
          this.conquestSim.awaitingSpawnSelect = true;
          this.reloading = false;
          this.adsBlend = 0;
          if (document.pointerLockElement === this.renderer.domElement) {
            document.exitPointerLock?.();
          }
          this.conquestSim.recordPlayerEliminated();
        }
      },
      onPlayerKilled: () => {},
      onKillFeed: (entry) => {
        this.nextKillId = pushKillFeedEntry(
          this.killFeed,
          this.nextKillId,
          entry.killer,
          entry.victim,
          entry.weapon,
          entry.killerTeam,
          entry.headshot
        );
      },
    });

    // Animar descenso de rampas blindadas de las 6 lanchas Higgins tras los 10s
    const rampAngle = THREE.MathUtils.lerp(0.08, -Math.PI * 0.44, this.conquestSim.higginsRampOpenRatio);
    for (let r = 0; r < this.higginsRamps.length; r++) {
      this.higginsRamps[r].rotation.x = rampAngle;
    }

    // Sincronizar 127 soldados instanciados y banderas de sector
    this.conquestVisuals?.sync(
      this.conquestSim.bots,
      this.conquestSim.playerFaction,
      this.conquestSim.sectors,
      this.conquestSim.matchTime
    );

    // 3. Cámara: Vista Táctica Superior (al morir / espera inicial invasora) o Primera Persona
    const inOverheadView =
      this.conquestSim.awaitingSpawnSelect ||
      (this.conquestSim.playerFaction === 'invader' && this.conquestSim.prepRemaining > 0);

    const spec = this.luaRuntime.weapons[this.activeWeaponId];
    const rig = this.weaponRigs[this.activeWeaponId];

    if (inOverheadView) {
      this.weaponAnchor.visible = false;
      this.muzzleLight.intensity = 0;
      if (Math.abs(this.camera.fov - 58) > 0.2) {
        this.camera.fov = 58;
        this.camera.updateProjectionMatrix();
      }
      this.camera.position.set(0, 152, 34);
      this.camera.lookAt(0, 0, -4);
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    } else {
      const effectivePitch = THREE.MathUtils.clamp(this.pitch + this.recoilPitch, -1.46, 1.46);
      const effectiveYaw = this.yaw + this.recoilYaw;
      if (isMoving && this.playerGrounded) {
        const speedMult =
          this.stance === 'prone'
            ? 4.6
            : this.stance === 'crouch'
              ? 6.4
              : sprint && rawAxes.moveFwd > 0.2
                ? 12.5
                : 8.5;
        this.walkBobPhase += dt * speedMult;
        const stepRate = this.stance === 'prone' ? 1.1 : this.stance === 'crouch' ? 1.45 : sprint ? 2.8 : 2.0;
        this.stepAccum += dt * stepRate;
        if (this.stepAccum >= 1) {
          this.stepAccum -= 1;
          soundEngine.playFootstep();
        }
      }
      const bobAmp = this.stance === 'prone' ? 0.012 : this.stance === 'crouch' ? 0.02 : 0.032;
      const bobY = isMoving ? Math.sin(this.walkBobPhase * 2) * bobAmp : 0;
      this.camera.position.set(
        this.conquestPlayerX,
        this.playerY + this.currentEyeHeight + this.stanceAnimImpulse + bobY,
        this.conquestPlayerZ
      );
      _eulerA.set(effectivePitch, effectiveYaw, 0, 'YXZ');
      this.camera.quaternion.setFromEuler(_eulerA);

      const isSwitching = this.switchPhase !== 'idle';
      const wantsAds =
        (this.input.mouseAdsDown || this.input.virtualInput.ads) && !this.reloading && !isSwitching;
      this.adsBlend = THREE.MathUtils.damp(this.adsBlend, wantsAds ? 1 : 0, 15, dt);

      const targetFov = THREE.MathUtils.lerp(this.settings.fov, spec.adsFov, this.adsBlend);
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = targetFov;
        this.camera.updateProjectionMatrix();
      }

      const usingSniperOverlay = spec.adsFov <= 35 && this.adsBlend > 0.72;
      if (rig) {
        this.weaponAnchor.visible = !usingSniperOverlay;
        _vecA.set(spec.hipPos.x, spec.hipPos.y, spec.hipPos.z);
        _vecB.set(spec.adsPos.x, spec.adsPos.y, spec.adsPos.z);
        const swayScale = 1 - this.adsBlend * 0.75;
        const swayX = Math.cos(this.walkBobPhase) * 0.008 * swayScale;
        const swayY = Math.abs(Math.sin(this.walkBobPhase)) * 0.007 * swayScale;
        const stanceRoll =
          (this.stance === 'prone' ? 0.22 : this.stance === 'crouch' ? 0.09 : 0) * (1 - this.adsBlend);
        const stanceDip =
          (this.stance === 'prone' ? -0.025 : this.stance === 'crouch' ? -0.012 : 0) * (1 - this.adsBlend);

        this.weaponAnchor.position.set(
          THREE.MathUtils.lerp(_vecA.x, _vecB.x, this.adsBlend) +
            (isMoving ? swayX : 0) +
            holsterBlendOffset * 0.05,
          THREE.MathUtils.lerp(_vecA.y, _vecB.y, this.adsBlend) -
            (isMoving ? swayY : 0) +
            stanceDip +
            this.stanceAnimImpulse * 0.35 -
            holsterBlendOffset * 0.19,
          THREE.MathUtils.lerp(_vecA.z, _vecB.z, this.adsBlend) + holsterBlendOffset * 0.06
        );
        this.weaponAnchor.rotation.set(
          -holsterBlendOffset * 0.45 + this.stanceAnimImpulse * 0.75,
          0,
          stanceRoll - holsterBlendOffset * 0.22
        );
        rig.mixer.update(dt);

        if (this.muzzleFlashTimer > 0) {
          this.muzzleFlashTimer -= dt;
          if (this.muzzleFlashTimer <= 0) {
            rig.muzzleFlashGroup.visible = false;
            this.muzzleLight.intensity = 0;
          }
        }
      }

      if (this.input.virtualInput.reloadQueued) {
        this.input.virtualInput.reloadQueued = false;
        if (!isSwitching) {
          this.tryStartReload(spec, rig);
        }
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
      const wantsFire = this.input.mouseFireDown || this.input.virtualInput.firing;
      if (wantsFire && !this.reloading && !isSwitching && this.fireCooldown <= 0) {
        const ammo = this.ammoState[this.activeWeaponId];
        const consumed = consumeAmmo(ammo);
        if (consumed.fired) {
          this.ammoState[this.activeWeaponId] = consumed.next;
          this.executeConquestPlayerShot(spec, rig, isMoving, wantsAds, effectiveYaw, effectivePitch);
          this.fireCooldown = 60 / spec.rpm;
        } else {
          this.tryStartReload(spec, rig);
        }
      }
    }

    // 4. Actualizar casquillos en el mundo y comprobar fin de partida
    this.world.step_simulation(dt);
    this.vfx.syncCasings(this.world.get_casing_data());

    if (this.conquestSim.winnerFaction) {
      this.emitHudSnapshot();
      this.setScreenState('gameover');
      return;
    }

    this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - dt);
    if (this.hitmarkerTimer === 0) this.hitmarkerKind = 'none';
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.083) {
      this.hudEmitTimer = 0;
      this.emitHudSnapshot();
    }
  }

  private executeConquestPlayerShot(
    spec: WeaponSpec,
    rig: WeaponInstanceRig | undefined,
    isMoving: boolean,
    isAds: boolean,
    effectiveYaw: number,
    effectivePitch: number
  ): void {
    this.shotsFired += 1;
    const spread = computeWeaponSpread(spec, isMoving, isAds, this.recoilBloom, this.stance);
    const sx = (Math.random() - 0.5) * spread * 2;
    const sy = (Math.random() - 0.5) * spread * 2;
    const cosP = Math.cos(effectivePitch + sy);
    const dx = -Math.sin(effectiveYaw + sx) * cosP;
    const dy = Math.sin(effectivePitch + sy);
    const dz = -Math.cos(effectiveYaw + sx) * cosP;

    const ox = this.conquestPlayerX;
    const oy = this.playerY + this.currentEyeHeight;
    const oz = this.conquestPlayerZ;

    const shotRes = this.conquestSim.firePlayerShot(ox, oy, oz, dx, dy, dz, spec);

    const stanceRecoilMult = this.stance === 'prone' ? 0.62 : this.stance === 'crouch' ? 0.8 : 1.0;
    this.recoilPitch += spec.recoilPitch * (isAds ? 0.65 : 1.0) * stanceRecoilMult;
    this.recoilYaw += (Math.random() - 0.5) * spec.recoilYaw * 2 * stanceRecoilMult;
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
      if (shotRes.hitKind !== 'none') {
        this.vfx.spawnTracer(_vecA.x, _vecA.y, _vecA.z, shotRes.hitX, shotRes.hitY, shotRes.hitZ);
        this.vfx.spawnImpactBurst(
          shotRes.hitX,
          shotRes.hitY,
          shotRes.hitZ,
          shotRes.hitKind === 'body' || shotRes.hitKind === 'head' ? 0xef4444 : 0xd6c7b2
        );
      }
      if (this.world) {
        rig.ejectionPort.getWorldPosition(_vecB);
        _vecC.set(spec.shellVelocity.x, spec.shellVelocity.y, spec.shellVelocity.z);
        _vecC.applyQuaternion(this.camera.quaternion);
        this.world.spawn_casing(_vecB.x, _vecB.y, _vecB.z, _vecC.x, _vecC.y, _vecC.z);
      }
    }

    if (shotRes.hitKind === 'body' || shotRes.hitKind === 'head') {
      this.shotsHit += 1;
      const isHead = shotRes.hitKind === 'head';
      this.hitmarkerKind = isHead ? 'head' : 'body';
      this.hitmarkerTimer = 0.18;
      soundEngine.playHitmarker(isHead);
      if (shotRes.killedBot) {
        this.conquestKills += 1;
        if (isHead) this.conquestHeadshots += 1;
        triggerTacticalVibration(isHead ? [18, 22, 32] : 20);
      }
    }
  }

  private emitHudSnapshot(): void {
    if (!this.world || !this.luaRuntime) return;
    const spec = this.luaRuntime.weapons[this.activeWeaponId];
    const now = performance.now();
    this.killFeed = this.killFeed.filter((k) => now - k.timestamp < 5500);

    const weaponsSnapshot: Record<WeaponId, WeaponAmmoState> = {};
    const weaponMeta: Record<WeaponId, WeaponHudMeta> = {};
    for (const id of this.activeWeaponOrder) {
      const wSpec = this.luaRuntime.weapons[id];
      if (!wSpec) continue;
      const ammo = this.ammoState[id] ?? { mag: wSpec.magSize, reserve: wSpec.reserveMax };
      weaponsSnapshot[id] = { ...ammo };
      weaponMeta[id] = {
        name: wSpec.name,
        category: wSpec.category,
        adsFov: wSpec.adsFov,
        slot: wSpec.slot,
      };
    }

    if (this.activeMode === 'conquest64') {
      const inOverhead =
        this.conquestSim.awaitingSpawnSelect ||
        (this.conquestSim.playerFaction === 'invader' && this.conquestSim.prepRemaining > 0);

      // Proyectar los 9 sectores a coordenadas normalizadas de pantalla si está en vista superior
      const projectedSectors: SectorState[] = this.conquestSim.sectors.map((s) => {
        if (!inOverhead) return { ...s };
        _vecA.set(s.x, 3.0, s.z).project(this.camera);
        return {
          ...s,
          screenX: Math.max(0.06, Math.min(0.94, (_vecA.x + 1) * 0.5)),
          screenY: Math.max(0.1, Math.min(0.9, (1 - _vecA.y) * 0.5)),
        };
      });

      const isDef = this.conquestSim.playerFaction === 'defender';
      const alliedConquestScore = isDef
        ? this.conquestSim.defenderScore
        : this.conquestSim.invaderScore;
      const hostileConquestScore = isDef
        ? this.conquestSim.invaderScore
        : this.conquestSim.defenderScore;
      const aliveCounts = this.conquestSim.getAliveCounts();
      const winnerTeam =
        this.conquestSim.winnerFaction === null
          ? null
          : this.conquestSim.winnerFaction === this.conquestSim.playerFaction
            ? 'ally'
            : 'hostile';

      this.onHudUpdate({
        hp: Math.round(this.conquestPlayerHp),
        maxHp: 100,
        alive: this.conquestPlayerAlive,
        respawnRemaining: Math.max(0, this.conquestRespawnRemaining),
        activeWeapon: this.activeWeaponId,
        weaponOrder: [...this.activeWeaponOrder],
        weaponMeta,
        weapons: weaponsSnapshot,
        switchingWeapon: this.switchPhase !== 'idle',
        stance: this.stance,
        reloading: this.reloading,
        reloadProgress: this.reloading ? 1 - Math.max(0, this.reloadTimer / spec.reloadDuration) : 0,
        ads: this.adsBlend > 0.35,
        crosshairSpread: computeWeaponSpread(spec, false, this.adsBlend > 0.5, this.recoilBloom, this.stance),
        hitmarkerKind: this.hitmarkerKind,
        damageFlash: this.damageFlash,
        alliedScore: alliedConquestScore,
        hostileScore: hostileConquestScore,
        targetScore: this.conquestSim.maxScore,
        matchTime: this.conquestSim.matchTime,
        kills: this.conquestKills,
        deaths: this.conquestDeaths,
        headshots: this.conquestHeadshots,
        shotsFired: this.shotsFired,
        shotsHit: this.shotsHit,
        playerX: this.conquestPlayerX,
        playerZ: this.conquestPlayerZ,
        playerYaw: this.yaw,
        blips: [...this.conquestSim.getMinimapBlips()],
        killFeed: [...this.killFeed],
        pointerLocked: this.input.pointerLocked,
        winnerTeam,
        matchRating: this.luaRuntime.computeMatchRating(
          this.conquestKills,
          this.conquestDeaths,
          this.conquestHeadshots
        ),
        gameMode: 'conquest64',
        playerFaction: this.conquestSim.playerFaction,
        prepRemaining: this.conquestSim.prepRemaining,
        awaitingSpawnSelect: this.conquestSim.awaitingSpawnSelect,
        selectedSpawnSector: this.conquestSim.selectedSpawnSector,
        sectors: projectedSectors,
        alliedTickets: alliedConquestScore,
        hostileTickets: hostileConquestScore,
        allyAliveCount: aliveCounts.allies,
        hostileAliveCount: aliveCounts.hostiles,
        allyTeamSize: 64,
        hostileTeamSize: 64,
        minimapHalfExtentX: 128,
        minimapHalfExtentZ: 138,
      });
      return;
    }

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
      weaponOrder: [...this.activeWeaponOrder],
      weaponMeta,
      weapons: weaponsSnapshot,
      switchingWeapon: this.switchPhase !== 'idle',
      stance: this.stance,
      reloading: this.reloading,
      reloadProgress: this.reloading ? 1 - Math.max(0, this.reloadTimer / spec.reloadDuration) : 0,
      ads: this.adsBlend > 0.35,
      crosshairSpread: computeWeaponSpread(spec, false, this.adsBlend > 0.5, this.recoilBloom, this.stance),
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
      gameMode: 'skirmish',
      playerFaction: null,
      prepRemaining: 0,
      awaitingSpawnSelect: false,
      selectedSpawnSector: null,
      sectors: [],
      alliedTickets: 0,
      hostileTickets: 0,
      allyAliveCount: 0,
      hostileAliveCount: 0,
      allyTeamSize: this.settings.alliesCount + 1,
      hostileTeamSize: this.settings.hostilesCount,
      minimapHalfExtentX: 38,
      minimapHalfExtentZ: 38,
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
    this.conquestVisuals?.dispose();
    this.skyAtmosphere.dispose();
    this.vfx.dispose();
    this.luaRuntime?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.mountEl) {
      this.mountEl.removeChild(this.renderer.domElement);
    }
  }
}
