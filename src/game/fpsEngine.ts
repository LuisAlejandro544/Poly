/**
 * Motor 3D principal del FPS táctico (Three.js + Rust WebAssembly + Blender GLB + Lua 5.5).
 *
 * Responsabilidades:
 * - Inicializar WebGLRenderer con detección de Software WebGL (SwiftShader) y RoomEnvironment PBR.
 * - Cargar el mapa Metropolitano, armas AK-47 y Glock 18, casquillos y bots desde los .glb de Blender.
 * - Ejecutar físicas de jugador, colisiones AABB y casquillos en Rust WASM y la IA táctica A* en tiempo real.
 * - Reproducir animaciones NLA de Blender (Idle, Fire, Reload, Draw, Run, Shoot, Death).
 * - Gestionar fogonazos, expulsión física de casquillos de latón, trazadoras e impactos sin GC.
 * - Soportar modos: Flyover de Título, Inspección en Armería y Combate en Primera Persona.
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import initWasm, { TacticalWorld } from '../wasm/pkg/tactical_core.js';
import collidersData from './metropolitanoColliders.json';
import { loadAllBlenderAssets, cloneBlenderObject, type BlenderAssetBundle } from './blenderAssetLoader';
import { initLuaRuntime, type LuaRuntimeState, type WeaponId, type WeaponSpec } from '../lua/luaRuntime';
import {
  applyReloadComplete,
  canStartReload,
  computeWeaponSpread,
  consumeAmmo,
  getGraphicsQualityProfile,
  getNextWeaponId,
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

// Objetos scratch pre-asignados para cero recolección de basura (Zero-GC) en el bucle de render
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _quatA = new THREE.Quaternion();
const _eulerA = new THREE.Euler(0, 0, 0, 'YXZ');

interface WeaponInstanceRig {
  group: THREE.Group;
  mixer: THREE.AnimationMixer;
  clips: Record<string, THREE.AnimationAction>;
  muzzlePoint: THREE.Object3D;
  ejectionPort: THREE.Object3D;
  muzzleFlashGroup: THREE.Group;
  muzzleLight: THREE.PointLight;
}

interface BotInstanceRig {
  id: number;
  team: 0 | 1;
  group: THREE.Group;
  mixer: THREE.AnimationMixer;
  clips: Record<string, THREE.AnimationAction>;
  currentAnim: string;
  muzzleFlash: THREE.Group;
  muzzleTimer: number;
}

interface TracerItem {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface ImpactItem {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

export class FpsEngine {
  private mountEl: HTMLElement;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight | null = null;
  private isSoftwareGl = false;
  private maxVisibleCasings = 24;
  private maxVisibleTracers = 14;
  private lastShadowMapSize = 1024;

  private luaRuntime: LuaRuntimeState | null = null;
  private world: TacticalWorld | null = null;
  private assets: BlenderAssetBundle | null = null;
  private alphaReleaseWarning: string | null = null;
  private usingAlphaReleaseWasm = false;

  // Escena del mapa y entidades
  private mapRoot: THREE.Object3D | null = null;
  private weaponAnchor = new THREE.Group();
  private weaponRigs: Partial<Record<WeaponId, WeaponInstanceRig>> = {};
  private activeWeaponId: WeaponId = 'ak47';

  // Escena de Armería (inspección 3D)
  private armoryRig: THREE.Group = new THREE.Group();
  private armoryWeaponRigs: Partial<Record<WeaponId, WeaponInstanceRig>> = {};
  private armorySelectedWeapon: WeaponId = 'ak47';
  private armoryYaw = -0.55;
  private armoryPitch = 0.08;
  private armoryFlashTimer = 0;

  // Casquillos, bots, trazadoras e impactos
  private casingMeshes: THREE.Object3D[] = [];
  private botRigs: Map<number, BotInstanceRig> = new Map();
  private tracers: TracerItem[] = [];
  private tracerCursor = 0;
  private impacts: ImpactItem[] = [];
  private impactCursor = 0;
  private dustPoints: THREE.Points | null = null;
  private muzzleFlashTexture: THREE.CanvasTexture | null = null;

  // Estado de simulación y juego
  private screenState: ScreenState = 'title';
  private settings: GameSettings;
  private initialized = false;
  private initializing = false;
  private destroyed = false;
  private frameId = 0;
  private lastTimeMs = 0;
  private flyoverTime = 0;

  // Estado de disparo, retroceso y recarga del jugador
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

  // Entrada de teclado, ratón y controles táctiles
  private keys = new Set<string>();
  private mouseFireDown = false;
  private mouseAdsDown = false;
  private mouseDragLooking = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private pointerLocked = false;
  private virtualInput: VirtualInputState = {
    moveX: 0,
    moveY: 0,
    sprint: false,
    jumpQueued: false,
    firing: false,
    ads: false,
    reloadQueued: false,
    switchWeaponQueued: null,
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

    this.setupRendererAndScene();
    this.bindInputListeners();
  }

  private detectSoftwareGl(): boolean {
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return true;
    }
  }

  private setupRendererAndScene() {
    this.isSoftwareGl = this.detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(this.mountEl.clientWidth || window.innerWidth, this.mountEl.clientHeight || window.innerHeight);

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.dataset.testid = 'fps-canvas';
    this.mountEl.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    // Atmósfera de ciudad en ruinas al atardecer con neblina de polvo en el horizonte
    const fogColor = new THREE.Color(0x887f74);
    this.scene.background = fogColor;
    this.scene.fog = new THREE.FogExp2(0x887f74, 0.0135);

    const aspect = (this.mountEl.clientWidth || window.innerWidth) / Math.max(1, this.mountEl.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, aspect, 0.05, 220);
    this.scene.add(this.camera);

    // Entorno PBR de estudio para reflejos reales en acero, latón y visores
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Iluminación cálida solar + relleno frío celeste con alto contraste arquitectónico
    const hemi = new THREE.HemisphereLight(0x9ab4d4, 0x2c2620, 0.62);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffdfb0, 2.65);
    sun.position.set(28, 42, 22);
    sun.castShadow = !this.isSoftwareGl;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 110;
    const d = 40;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    this.sunLight = sun;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0x89b4e8, 0.75);
    rim.position.set(-24, 18, -28);
    this.scene.add(rim);

    // Soporte de arma acoplado a la cámara en primera persona
    this.camera.add(this.weaponAnchor);
    this.weaponAnchor.visible = false;

    // Soporte de armería en escena
    this.armoryRig.visible = false;
    this.scene.add(this.armoryRig);

    this.createPoolsAndAtmosphere();
    this.applyGraphicsProfile(this.settings);
    this.startLoop();
  }

  private applyGraphicsProfile(settings: GameSettings) {
    const profile = getGraphicsQualityProfile(
      settings.graphicsQuality,
      this.isSoftwareGl,
      window.devicePixelRatio || 1
    );

    this.maxVisibleCasings = profile.maxCasings;
    this.maxVisibleTracers = profile.maxTracers;

    if (this.renderer) {
      this.renderer.setPixelRatio(profile.pixelRatio);
      this.renderer.shadowMap.enabled = profile.shadowsEnabled;
      const w = this.mountEl.clientWidth || window.innerWidth;
      const h = Math.max(1, this.mountEl.clientHeight || window.innerHeight);
      this.renderer.setSize(w, h);
    }

    if (this.sunLight) {
      this.sunLight.castShadow = profile.shadowsEnabled;
      if (this.lastShadowMapSize !== profile.shadowMapSize) {
        this.lastShadowMapSize = profile.shadowMapSize;
        this.sunLight.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
      }
      if (this.renderer) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    }

    if (this.dustPoints) {
      this.dustPoints.visible = profile.dustVisible;
    }

    if (this.scene?.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = profile.fogDensity;
    }

    this.botRigs.forEach((rig) => {
      rig.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).castShadow = profile.shadowsEnabled;
        }
      });
    });

    for (let i = profile.maxCasings; i < this.casingMeshes.length; i++) {
      this.casingMeshes[i].visible = false;
    }
    for (let i = profile.maxTracers; i < this.tracers.length; i++) {
      this.tracers[i].mesh.visible = false;
      this.tracers[i].life = 0;
    }
  }

  private createPoolsAndAtmosphere() {
    // Pool de trazadoras balísticas
    const tracerGeo = new THREE.BoxGeometry(0.024, 0.024, 1.8);
    const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd27d, transparent: true, opacity: 0.9 });
    for (let i = 0; i < 20; i++) {
      const mesh = new THREE.Mesh(tracerGeo, tracerMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.tracers.push({ mesh, life: 0, maxLife: 0.08 });
    }

    // Pool de chispas/polvo de impacto
    const impGeo = new THREE.BoxGeometry(0.07, 0.07, 0.07);
    const impMat = new THREE.MeshBasicMaterial({ color: 0xffa94d });
    for (let i = 0; i < 32; i++) {
      const mesh = new THREE.Mesh(impGeo, impMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.impacts.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0 });
    }

    // Partículas de ceniza/polvo flotando en Metropolitano
    const count = 180;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 70;
      positions[i * 3 + 1] = 0.4 + Math.random() * 9.0;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 70;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const pMat = new THREE.PointsMaterial({ color: 0xd8cab8, size: 0.14, transparent: true, opacity: 0.45 });
    this.dustPoints = new THREE.Points(pGeo, pMat);
    this.scene.add(this.dustPoints);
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

      this.buildMapAndWorld();
      this.buildWeaponRigs();
      this.buildShellCasingPool();
      this.buildArmoryShowcase();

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

  private buildMapAndWorld() {
    if (!this.assets || !this.luaRuntime) return;
    const rules = this.luaRuntime.matchRules;

    this.mapRoot = this.assets.metropolitano.scene;
    this.scene.add(this.mapRoot);

    this.world = new TacticalWorld(
      this.settings.targetScore || rules.targetScore,
      rules.botAccuracy,
      rules.respawnDelay
    );
    const activeColliders = this.resolveInitialColliders();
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

  private applyCollidersToEngine(colliders: ColliderBox[]) {
    if (this.world) {
      this.world.clear_colliders();
      for (const c of colliders) {
        this.world.add_collider(c.minX, c.minY, c.minZ, c.maxX, c.maxY, c.maxZ);
      }
    }
  }

  public updateCollidersFromJson(collidersJson: string | null) {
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

  private createWeaponRigFromGltf(gltf: GLTF): WeaponInstanceRig {
    const cloned = cloneBlenderObject(gltf.scene);
    const group = new THREE.Group();
    group.add(cloned);

    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).castShadow = false;
        (obj as THREE.Mesh).receiveShadow = true;
      }
    });

    const muzzlePoint = cloned.getObjectByName('MuzzlePoint') ?? cloned;
    const ejectionPort = cloned.getObjectByName('EjectionPort') ?? cloned;

    // Fogonazo con textura radial de estrella y transparencia aditiva (sin bordes cuadrados)
    const muzzleFlashGroup = this.createMuzzleFlashGroup(0.24);
    muzzleFlashGroup.visible = false;
    muzzlePoint.add(muzzleFlashGroup);

    const muzzleLight = new THREE.PointLight(0xffaa33, 0, 7);
    muzzlePoint.add(muzzleLight);

    const mixer = new THREE.AnimationMixer(cloned);
    const clips: Record<string, THREE.AnimationAction> = {};
    for (const clip of gltf.animations) {
      const action = mixer.clipAction(clip);
      if (clip.name === 'Idle') {
        action.loop = THREE.LoopRepeat;
      } else {
        action.loop = THREE.LoopOnce;
        action.clampWhenFinished = false;
      }
      clips[clip.name] = action;
    }
    clips['Idle']?.play();

    return {
      group,
      mixer,
      clips,
      muzzlePoint,
      ejectionPort,
      muzzleFlashGroup,
      muzzleLight,
    };
  }

  private buildWeaponRigs() {
    if (!this.assets) return;
    const akRig = this.createWeaponRigFromGltf(this.assets.ak47);
    const g18Rig = this.createWeaponRigFromGltf(this.assets.glock18);

    this.weaponRigs.ak47 = akRig;
    this.weaponRigs.glock18 = g18Rig;
    this.weaponAnchor.add(akRig.group, g18Rig.group);

    akRig.group.visible = true;
    g18Rig.group.visible = false;
  }

  private buildShellCasingPool() {
    if (!this.assets) return;
    for (let i = 0; i < 48; i++) {
      const mesh = cloneBlenderObject(this.assets.shellCasing.scene);
      mesh.visible = false;
      mesh.scale.setScalar(1.35);
      this.scene.add(mesh);
      this.casingMeshes.push(mesh);
    }
  }

  private buildArmoryShowcase() {
    if (!this.assets) return;
    const ak = this.createWeaponRigFromGltf(this.assets.ak47);
    const g18 = this.createWeaponRigFromGltf(this.assets.glock18);
    // Ocultar brazos en la vitrina de armería para apreciar el arma completa
    for (const rig of [ak, g18]) {
      ['LeftArm', 'RightArm', 'LeftSleeve', 'RightSleeve'].forEach((n) => {
        const obj = rig.group.getObjectByName(n);
        if (obj) obj.visible = false;
      });
    }
    g18.group.scale.setScalar(1.65);
    ak.group.scale.setScalar(1.15);

    this.armoryWeaponRigs.ak47 = ak;
    this.armoryWeaponRigs.glock18 = g18;
    this.armoryRig.add(ak.group, g18.group);
    g18.group.visible = false;
  }

  private ensureBotRig(id: number, team: 0 | 1): BotInstanceRig | null {
    const existing = this.botRigs.get(id);
    if (existing) return existing;
    if (!this.assets) return null;

    const cloned = cloneBlenderObject(this.assets.soldierBot.scene);
    const group = new THREE.Group();
    group.add(cloned);

    // Teñir armadura y uniforme por equipo (Aliados azul cobalto vs Hostiles rojo carmesí)
    const armorColor = team === 0 ? new THREE.Color(0x2563eb) : new THREE.Color(0xb91c1c);
    const uniformColor = team === 0 ? new THREE.Color(0x2a3644) : new THREE.Color(0x3a2624);
    const visorColor = team === 0 ? new THREE.Color(0x38bdf8) : new THREE.Color(0xf87171);

    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.castShadow = !this.isSoftwareGl && this.settings.graphicsQuality !== 'low';
        m.receiveShadow = true;
        const orig = m.material as THREE.MeshStandardMaterial;
        if (orig && orig.name) {
          const mat = orig.clone();
          if (orig.name.includes('ArmorMat')) mat.color.copy(armorColor);
          else if (orig.name.includes('UniformMat')) mat.color.copy(uniformColor);
          else if (orig.name.includes('VisorMat')) {
            mat.color.copy(visorColor);
            mat.emissive.copy(visorColor);
          }
          m.material = mat;
        }
      }
    });

    // Indicador táctico flotante sobre aliados para identificación rápida
    if (team === 0) {
      const markerGeo = new THREE.OctahedronGeometry(0.11, 0);
      const markerMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      const marker = new THREE.Mesh(markerGeo, markerMat);
      marker.position.set(0, 2.08, 0);
      group.add(marker);
    }

    const muzzleAnchor = cloned.getObjectByName('BotMuzzle') ?? cloned;
    const muzzleFlash = this.createMuzzleFlashGroup(0.36);
    muzzleFlash.visible = false;
    muzzleAnchor.add(muzzleFlash);

    const mixer = new THREE.AnimationMixer(cloned);
    const clips: Record<string, THREE.AnimationAction> = {};
    for (const clip of this.assets.soldierBot.animations) {
      const action = mixer.clipAction(clip);
      if (clip.name === 'Death') {
        action.loop = THREE.LoopOnce;
        action.clampWhenFinished = true;
      } else {
        action.loop = THREE.LoopRepeat;
      }
      clips[clip.name] = action;
    }
    clips['Idle']?.play();

    this.scene.add(group);
    const rig: BotInstanceRig = {
      id,
      team,
      group,
      mixer,
      clips,
      currentAnim: 'Idle',
      muzzleFlash,
      muzzleTimer: 0,
    };
    this.botRigs.set(id, rig);
    return rig;
  }

  public startNewMatch() {
    if (!this.world || !this.luaRuntime) return;
    const rules = this.luaRuntime.matchRules;
    const allies = Math.max(1, Math.min(6, this.settings.botsPerTeam));
    const hostiles = Math.max(1, Math.min(6, this.settings.botsPerTeam + 1));

    // Limpiar rigs anteriores si cambió el número de bots
    this.botRigs.forEach((rig) => this.scene.remove(rig.group));
    this.botRigs.clear();

    this.world.reset_match(allies, hostiles, this.settings.targetScore, rules.botAccuracy);

    this.yaw = 0;
    this.pitch = 0;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.recoilBloom = 0;
    this.fireCooldown = 0;
    this.reloading = false;
    this.reloadTimer = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.killFeed = [];

    const ak = this.luaRuntime.weapons.ak47;
    const g18 = this.luaRuntime.weapons.glock18;
    this.ammoState = {
      ak47: { mag: ak.magSize, reserve: ak.reserveMax },
      glock18: { mag: g18.magSize, reserve: g18.reserveMax },
    };

    this.switchWeapon('ak47', true);
    this.setScreenState('playing');
    this.emitHudSnapshot();
  }

  public setScreenState(next: ScreenState) {
    this.screenState = next;
    document.body.dataset.state = next;

    this.weaponAnchor.visible = next === 'playing' || next === 'paused';
    this.armoryRig.visible = next === 'armory';

    if (next === 'playing') {
      void acquireCombatDisplayLock();
    } else {
      void releaseCombatDisplayLock();
      this.keys.clear();
      this.mouseFireDown = false;
      this.mouseAdsDown = false;
      this.virtualInput.firing = false;
      this.virtualInput.ads = false;
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    }

    this.onScreenStateChange(next);
  }

  public updateSettings(next: GameSettings) {
    const graphicsChanged =
      next.graphicsQuality !== this.settings.graphicsQuality || next.fpsLimit !== this.settings.fpsLimit;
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

  public selectArmoryWeapon(id: WeaponId) {
    this.armorySelectedWeapon = id;
    if (this.armoryWeaponRigs.ak47) this.armoryWeaponRigs.ak47.group.visible = id === 'ak47';
    if (this.armoryWeaponRigs.glock18) this.armoryWeaponRigs.glock18.group.visible = id === 'glock18';
    soundEngine.playUiClick(true);
  }

  public triggerArmoryFire() {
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
    rig.muzzleLight.intensity = 4.5;
    soundEngine.playGunshot(spec.soundProfile, 0);

    // Eyectar casquillo físico también en la armería
    if (this.world) {
      rig.ejectionPort.getWorldPosition(_vecA);
      this.world.spawn_casing(_vecA.x, _vecA.y, _vecA.z, 1.4, 1.6, 0.5);
    }
  }

  public triggerArmoryReload() {
    const rig = this.armoryWeaponRigs[this.armorySelectedWeapon];
    if (!rig) return;
    const reloadAction = rig.clips['Reload'];
    if (reloadAction) {
      reloadAction.reset().play();
      soundEngine.playReloadSequence(this.armorySelectedWeapon);
    }
  }

  public switchWeapon(id: WeaponId, silent = false) {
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
      soundEngine.playWeaponSwitch();
    }
  }

  public requestPointerLock() {
    if (this.screenState !== 'playing') return;
    if (this.settings.touchMode === 'always') return;
    try {
      this.renderer.domElement.requestPointerLock?.();
    } catch {
      // Ignorado en navegadores móviles o entornos sin PointerLock
    }
  }

  public setVirtualInput(patch: Partial<VirtualInputState>) {
    Object.assign(this.virtualInput, patch);
  }

  public applyLookDelta(deltaX: number, deltaY: number) {
    if (this.screenState === 'armory') {
      this.armoryYaw += deltaX * 0.008;
      this.armoryPitch = THREE.MathUtils.clamp(this.armoryPitch + deltaY * 0.006, -0.7, 0.7);
      return;
    }
    if (this.screenState !== 'playing') return;
    const adsScale = this.mouseAdsDown || this.virtualInput.ads ? 0.58 : 1.0;
    const sens = 0.0022 * this.settings.sensitivity * adsScale;
    this.yaw -= deltaX * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch - deltaY * sens, -1.45, 1.45);
  }

  private bindInputListeners() {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const code = e.code;

      if (this.screenState === 'playing') {
        if (code === 'Escape' || code === 'KeyP') {
          this.setScreenState('paused');
          return;
        }
        if (code === 'KeyR') {
          this.virtualInput.reloadQueued = true;
        } else if (code === 'Digit1') {
          this.virtualInput.switchWeaponQueued = 'ak47';
        } else if (code === 'Digit2') {
          this.virtualInput.switchWeaponQueued = 'glock18';
        } else if (code === 'KeyQ') {
          this.virtualInput.switchWeaponQueued = getNextWeaponId(this.activeWeaponId);
        } else if (code === 'Space') {
          this.virtualInput.jumpQueued = true;
        }
      } else if (this.screenState === 'paused' && (code === 'Escape' || code === 'KeyP')) {
        this.setScreenState('playing');
        return;
      }

      this.keys.add(code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    const onBlur = () => {
      this.keys.clear();
      this.mouseFireDown = false;
      this.mouseAdsDown = false;
      this.mouseDragLooking = false;
    };

    const onPointerLockChange = () => {
      this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.target !== this.renderer.domElement) return;
      soundEngine.unlock();
      if (this.screenState === 'armory') {
        this.mouseDragLooking = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        return;
      }
      if (this.screenState !== 'playing') return;

      if (!this.pointerLocked && this.settings.touchMode !== 'always') {
        this.requestPointerLock();
      }
      if (e.button === 0) {
        this.mouseFireDown = true;
        this.mouseDragLooking = !this.pointerLocked;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      } else if (e.button === 2) {
        this.mouseAdsDown = true;
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) {
        this.mouseFireDown = false;
        this.mouseDragLooking = false;
      } else if (e.button === 2) {
        this.mouseAdsDown = false;
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (this.screenState === 'playing' && this.pointerLocked) {
        // Ignorar saltos espurios al activar PointerLock
        if (Math.abs(e.movementX) > 160 || Math.abs(e.movementY) > 160) return;
        this.applyLookDelta(e.movementX, e.movementY);
      } else if (this.mouseDragLooking) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.applyLookDelta(dx, dy);
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      if (this.screenState === 'playing') e.preventDefault();
    };

    const onResize = () => {
      const w = this.mountEl.clientWidth || window.innerWidth;
      const h = Math.max(1, this.mountEl.clientHeight || window.innerHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onBlur);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('resize', onResize);

    this.cleanupListeners = () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onBlur);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('resize', onResize);
    };
  }

  private cleanupListeners: () => void = () => {};

  private startLoop() {
    this.lastTimeMs = performance.now() - 40;
    const tick = () => {
      if (this.destroyed) return;

      if (!this.isSoftwareGl) {
        this.frameId = requestAnimationFrame(tick);
      }

      const now = performance.now();
      const elapsedMs = now - this.lastTimeMs;
      const minIntervalMs = this.settings.fpsLimit === 30 ? 31.5 : 15.0;
      if (!this.isSoftwareGl && elapsedMs < minIntervalMs) {
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, elapsedMs / 1000));
      this.lastTimeMs = now;

      this.updateFrame(dt);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.destroyed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateFrame(dt: number) {
    // Partículas ambientales flotando suavemente
    if (this.dustPoints) {
      this.dustPoints.rotation.y += dt * 0.012;
    }

    this.updateTracersAndImpacts(dt);

    if (this.screenState === 'title' || this.screenState === 'settings' || this.screenState === 'loading') {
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
      this.camera.position.set(0, 6.2, 18.0);
      this.camera.lookAt(0, 5.8, 16.5);
      this.armoryRig.position.set(0.05, 5.75, 16.95);
      this.armoryRig.rotation.set(this.armoryPitch, this.armoryYaw, 0);
      this.armoryYaw += dt * 0.14;

      const activeArmoryRig = this.armoryWeaponRigs[this.armorySelectedWeapon];
      if (activeArmoryRig) {
        activeArmoryRig.mixer.update(dt);
        if (this.armoryFlashTimer > 0) {
          this.armoryFlashTimer -= dt;
          if (this.armoryFlashTimer <= 0) {
            activeArmoryRig.muzzleFlashGroup.visible = false;
            activeArmoryRig.muzzleLight.intensity = 0;
          }
        }
      }
      this.stepCasingsVisual(dt);
      return;
    }

    if (this.screenState === 'paused' || this.screenState === 'gameover') {
      return;
    }

    // === MODO JUGANDO ('playing') ===
    if (!this.world || !this.luaRuntime) return;

    // 1. Procesar entradas de movimiento
    let moveFwd = this.virtualInput.moveY;
    let moveRight = this.virtualInput.moveX;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveFwd += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveFwd -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;
    moveFwd = THREE.MathUtils.clamp(moveFwd, -1, 1);
    moveRight = THREE.MathUtils.clamp(moveRight, -1, 1);

    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.virtualInput.sprint;
    const jump = this.virtualInput.jumpQueued;
    this.virtualInput.jumpQueued = false;

    if (this.virtualInput.switchWeaponQueued) {
      this.switchWeapon(this.virtualInput.switchWeaponQueued);
      this.virtualInput.switchWeaponQueued = null;
    }

    // Enviar mirada (incluyendo retroceso acumulado) a Rust WASM
    const effectivePitch = THREE.MathUtils.clamp(this.pitch + this.recoilPitch, -1.46, 1.46);
    const effectiveYaw = this.yaw + this.recoilYaw;
    this.world.set_player_look(effectiveYaw, effectivePitch);

    const wasAlive = this.world.player_alive();
    this.world.step_player(moveFwd, moveRight, sprint, jump, dt);
    this.world.step_simulation(dt);
    const playerAlive = this.world.player_alive();

    if (!wasAlive && playerAlive) {
      this.yaw = 0;
      this.pitch = 0;
      this.recoilPitch = 0;
      this.recoilYaw = 0;
    }

    // Suavizado de retorno de retroceso
    this.recoilPitch = THREE.MathUtils.damp(this.recoilPitch, 0, 12, dt);
    this.recoilYaw = THREE.MathUtils.damp(this.recoilYaw, 0, 12, dt);
    this.recoilBloom = THREE.MathUtils.damp(this.recoilBloom, 0, 10, dt);

    const isMoving = Math.abs(moveFwd) > 0.1 || Math.abs(moveRight) > 0.1;

    // 2. Actualizar cámara en primera persona
    const px = this.world.player_x();
    const py = this.world.player_y();
    const pz = this.world.player_z();

    if (playerAlive && isMoving && py <= 0.05) {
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
    const wantsAds = (this.mouseAdsDown || this.virtualInput.ads) && !this.reloading && playerAlive;
    this.adsBlend = THREE.MathUtils.damp(this.adsBlend, wantsAds ? 1 : 0, 15, dt);

    const targetFov = THREE.MathUtils.lerp(this.settings.fov, spec.adsFov, this.adsBlend);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    if (rig && playerAlive) {
      this.weaponAnchor.visible = true;
      const hipPos = this.activeWeaponId === 'ak47' ? _vecA.set(0.20, -0.165, -0.35) : _vecA.set(0.18, -0.155, -0.32);
      const adsPos = this.activeWeaponId === 'ak47' ? _vecB.set(0.0, -0.105, -0.26) : _vecB.set(0.0, -0.095, -0.26);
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
          rig.muzzleLight.intensity = 0;
        }
      }
    } else {
      this.weaponAnchor.visible = false;
    }

    // Recarga
    if (this.virtualInput.reloadQueued) {
      this.virtualInput.reloadQueued = false;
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

    // Disparo automático
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    const wantsFire = (this.mouseFireDown || this.virtualInput.firing) && playerAlive;
    if (wantsFire && !this.reloading && this.fireCooldown <= 0) {
      const ammo = this.ammoState[this.activeWeaponId];
      const consumed = consumeAmmo(ammo);
      if (consumed.fired) {
        this.ammoState[this.activeWeaponId] = consumed.next;
        this.executePlayerShot(spec, rig, isMoving, wantsAds);
        this.fireCooldown = 60 / spec.rpm;
      } else {
        // Recarga automática al vaciar cargador
        this.tryStartReload(spec, rig);
      }
    }

    // 4. Sincronizar bots, eventos de combate y casquillos desde Rust WASM
    const botData = this.world.get_bot_data();
    const events = this.world.get_events();
    this.syncBotsFromWasm(botData, dt);
    this.processWasmEvents(events, botData, px, pz, effectiveYaw);
    this.stepCasingsVisual(dt);

    // Verificar fin de partida
    if (this.world.match_over()) {
      this.emitHudSnapshot();
      this.setScreenState('gameover');
      return;
    }

    // Decaimiento de indicadores HUD
    this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - dt);
    if (this.hitmarkerTimer === 0) this.hitmarkerKind = 'none';
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);

    // Emitir snapshot HUD hacia React a ~15Hz
    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.065) {
      this.hudEmitTimer = 0;
      this.emitHudSnapshot();
    }
  }

  private tryStartReload(spec: WeaponSpec, rig?: WeaponInstanceRig) {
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

  private executePlayerShot(spec: WeaponSpec, rig: WeaponInstanceRig | undefined, isMoving: boolean, isAds: boolean) {
    if (!this.world || !this.luaRuntime) return;
    this.shotsFired += 1;

    const spread = computeWeaponSpread(spec, isMoving, isAds, this.recoilBloom);
    const res = this.world.fire_player_shot(spread, spec.damage, spec.headshotMultiplier);

    const hitType = res[0];
    const hx = res[1];
    const hy = res[2];
    const hz = res[3];
    const killedBotId = Math.round(res[7]);

    // Retroceso y dispersión progresiva
    this.recoilPitch += spec.recoilPitch * (isAds ? 0.65 : 1.0);
    this.recoilYaw += (Math.random() - 0.5) * spec.recoilYaw * 2;
    this.recoilBloom = Math.min(0.045, this.recoilBloom + 0.0075);

    soundEngine.playGunshot(spec.soundProfile, 0);

    if (rig) {
      // Animación de retroceso y cerrojo/corredera de Blender
      rig.clips['Fire']?.reset().play();

      // Fogonazo
      this.muzzleFlashTimer = 0.055;
      rig.muzzleFlashGroup.visible = true;
      rig.muzzleFlashGroup.rotation.z = Math.random() * Math.PI * 2;
      rig.muzzleLight.intensity = 5.0;

      // Trazadora desde la boca del arma hasta el punto de impacto
      rig.muzzlePoint.getWorldPosition(_vecA);
      if (hitType > 0) {
        this.spawnTracer(_vecA.x, _vecA.y, _vecA.z, hx, hy, hz);
        this.spawnImpactBurst(hx, hy, hz, hitType >= 2 ? 0xef4444 : 0xd6c7b2);
      }

      // Expulsar casquillo físico por EjectionPort hacia la derecha (+X en cámara)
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
        this.pushKillFeed('TÚ', `Hostil #${killedBotId}`, spec.name, 'ally', isHead);
      }
    }
  }

  private stepCasingsVisual(dt: number) {
    if (!this.world) return;
    if (this.screenState === 'armory') {
      this.world.step_simulation(dt);
    }
    const data = this.world.get_casing_data();
    const limit = Math.min(this.casingMeshes.length, this.maxVisibleCasings);
    for (let i = 0; i < this.casingMeshes.length; i++) {
      const mesh = this.casingMeshes[i];
      if (i >= limit) {
        mesh.visible = false;
        continue;
      }
      const base = i * 7;
      const active = data[base] > 0.5;
      mesh.visible = active;
      if (active) {
        mesh.position.set(data[base + 1], data[base + 2], data[base + 3]);
        mesh.rotation.set(data[base + 4], data[base + 5], data[base + 6]);
      }
    }
  }

  private syncBotsFromWasm(botData: Float32Array, dt: number) {
    for (let i = 0; i + 7 < botData.length; i += 8) {
      const id = Math.round(botData[i]);
      const team = (Math.round(botData[i + 1]) === 1 ? 1 : 0) as 0 | 1;
      const x = botData[i + 2];
      const y = botData[i + 3];
      const z = botData[i + 4];
      const yaw = botData[i + 5];
      const state = Math.round(botData[i + 6]);
      const hpOrDead = botData[i + 7];

      const rig = this.ensureBotRig(id, team);
      if (!rig) continue;

      if (hpOrDead < -1.5) {
        rig.group.visible = false;
        continue;
      }

      rig.group.visible = true;
      rig.group.position.set(x, y, z);
      rig.group.rotation.y = yaw;

      const desiredClip =
        state === 3 ? 'Death' : state === 2 ? 'Shoot' : state === 1 ? 'Run' : 'Idle';

      if (rig.currentAnim !== desiredClip) {
        rig.clips[rig.currentAnim]?.fadeOut(0.12);
        const nextAction = rig.clips[desiredClip] ?? rig.clips['Idle'];
        nextAction?.reset().fadeIn(0.12).play();
        rig.currentAnim = desiredClip;
      }

      rig.mixer.update(dt);

      if (rig.muzzleTimer > 0) {
        rig.muzzleTimer -= dt;
        if (rig.muzzleTimer <= 0) {
          rig.muzzleFlash.visible = false;
        }
      }
    }
  }

  private processWasmEvents(
    events: Float32Array,
    botData: Float32Array,
    px: number,
    pz: number,
    playerYaw: number
  ) {
    if (!this.world) return;
    const rightX = Math.cos(playerYaw);
    const rightZ = -Math.sin(playerYaw);
    const playerAliveNow = this.world.player_alive();

    for (let i = 0; i + 7 < events.length; i += 8) {
      const evType = Math.round(events[i]);
      if (evType === 1) {
        const sx = events[i + 1];
        const sy = events[i + 2];
        const sz = events[i + 3];
        const ex = events[i + 4];
        const ey = events[i + 5];
        const ez = events[i + 6];
        const team = Math.round(events[i + 7]);

        this.spawnTracer(sx, sy, sz, ex, ey, ez);
        const dx = sx - px;
        const dz = sz - pz;
        const dist = Math.hypot(dx, dz);
        const pan = dist > 0.2 ? (dx * rightX + dz * rightZ) / dist : 0;
        soundEngine.playGunshot('rifle_762', dist, pan);

        // Activar fogonazo en el bot más cercano de ese equipo
        let bestId = -1;
        let bestDistSq = 2.25;
        for (let j = 0; j + 7 < botData.length; j += 8) {
          if (Math.round(botData[j + 1]) !== team || botData[j + 7] < 0) continue;
          const bx = botData[j + 2];
          const bz = botData[j + 4];
          const d2 = (bx - sx) * (bx - sx) + (bz - sz) * (bz - sz);
          if (d2 < bestDistSq) {
            bestDistSq = d2;
            bestId = Math.round(botData[j]);
          }
        }
        if (bestId > 0) {
          const rig = this.botRigs.get(bestId);
          if (rig) {
            rig.muzzleFlash.visible = true;
            rig.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
            rig.muzzleTimer = 0.05;
          }
        }
      } else if (evType === 2) {
        this.damageFlash = 0.9;
        soundEngine.playPlayerHurt();
        triggerTacticalVibration(32);

        if (!playerAliveNow) {
          const killerBotId = Math.round(events[i + 5]);
          const killerLabel = killerBotId > 0 ? `Hostil #${killerBotId}` : 'Escuadrón Hostil';
          this.pushKillFeed(killerLabel, 'TÚ', 'AK-47', 'hostile', false);
        }
      } else if (evType === 3) {
        const killerId = Math.round(events[i + 1]);
        const victimId = Math.round(events[i + 2]);
        const killerTeam = Math.round(events[i + 3]) === 0 ? 'ally' : 'hostile';
        const killerLabel = `${killerTeam === 'ally' ? 'Aliado' : 'Hostil'} #${killerId}`;
        const victimLabel = `${killerTeam === 'ally' ? 'Hostil' : 'Aliado'} #${victimId}`;
        this.pushKillFeed(killerLabel, victimLabel, 'AK-47', killerTeam, false);
      }
    }
  }

  private pushKillFeed(
    killer: string,
    victim: string,
    weapon: string,
    killerTeam: 'ally' | 'hostile',
    headshot: boolean
  ) {
    this.killFeed.unshift({
      id: this.nextKillId++,
      killer,
      victim,
      weapon,
      killerTeam,
      headshot,
      timestamp: performance.now(),
    });
    if (this.killFeed.length > 4) {
      this.killFeed.length = 4;
    }
  }

  private spawnTracer(sx: number, sy: number, sz: number, ex: number, ey: number, ez: number) {
    const tracerPoolLimit = Math.max(1, Math.min(this.tracers.length, this.maxVisibleTracers));
    const t = this.tracers[this.tracerCursor % tracerPoolLimit];
    this.tracerCursor++;
    _vecA.set(sx, sy, sz);
    _vecB.set(ex, ey, ez);
    const dist = _vecA.distanceTo(_vecB);
    if (dist < 0.3) return;
    t.mesh.position.copy(_vecA).lerp(_vecB, 0.5);
    t.mesh.lookAt(_vecB);
    t.mesh.scale.set(1, 1, Math.min(dist, 3.5));
    t.mesh.visible = true;
    t.life = t.maxLife;
  }

  private spawnImpactBurst(x: number, y: number, z: number, colorHex: number) {
    for (let k = 0; k < 4; k++) {
      const p = this.impacts[this.impactCursor % this.impacts.length];
      this.impactCursor++;
      p.mesh.position.set(x, y, z);
      (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
      p.vx = (Math.random() - 0.5) * 3.5;
      p.vy = 1.0 + Math.random() * 2.5;
      p.vz = (Math.random() - 0.5) * 3.5;
      p.life = 0.24;
      p.mesh.visible = true;
    }
  }

  private updateTracersAndImpacts(dt: number) {
    for (const t of this.tracers) {
      if (t.life > 0) {
        t.life -= dt;
        if (t.life <= 0) t.mesh.visible = false;
      }
    }
    for (const p of this.impacts) {
      if (p.life > 0) {
        p.life -= dt;
        p.vy -= 12 * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        if (p.life <= 0) p.mesh.visible = false;
      }
    }
  }

  private emitHudSnapshot() {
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
      pointerLocked: this.pointerLocked,
      winnerTeam: wTeam === 0 ? 'ally' : wTeam === 1 ? 'hostile' : null,
      matchRating: this.luaRuntime.computeMatchRating(kills, deaths, headshots),
    });
  }

  /**
   * Genera y cachea una textura procedural de fogonazo radial en estrella con bordes completamente transparentes.
   */
  private getMuzzleFlashTexture(): THREE.CanvasTexture {
    if (this.muzzleFlashTexture) return this.muzzleFlashTexture;

    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const cx = size / 2;
      const cy = size / 2;
      ctx.clearRect(0, 0, size, size);

      // Halo suave externo que decae a alfa 0 antes de tocar el borde del lienzo
      const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, size * 0.44);
      glow.addColorStop(0.0, 'rgba(255, 252, 232, 0.98)');
      glow.addColorStop(0.22, 'rgba(255, 210, 110, 0.85)');
      glow.addColorStop(0.52, 'rgba(255, 115, 25, 0.35)');
      glow.addColorStop(1.0, 'rgba(255, 70, 0, 0.0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.44, 0, Math.PI * 2);
      ctx.fill();

      // Picos irregulares de llama radial (8 pétalos asimétricos)
      const spikes = 8;
      for (let i = 0; i < spikes; i++) {
        const angle = (i / spikes) * Math.PI * 2;
        const len = i % 2 === 0 ? size * 0.46 : size * 0.34;
        const spread = i % 2 === 0 ? 0.17 : 0.13;
        const tipX = cx + Math.cos(angle) * len;
        const tipY = cy + Math.sin(angle) * len;
        const grad = ctx.createLinearGradient(cx, cy, tipX, tipY);
        grad.addColorStop(0.0, 'rgba(255, 250, 220, 0.98)');
        grad.addColorStop(0.45, 'rgba(255, 165, 45, 0.78)');
        grad.addColorStop(1.0, 'rgba(255, 80, 0, 0.0)');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(angle - spread) * (size * 0.10), cy + Math.sin(angle - spread) * (size * 0.10));
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(cx + Math.cos(angle + spread) * (size * 0.10), cy + Math.sin(angle + spread) * (size * 0.10));
        ctx.closePath();
        ctx.fill();
      }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    this.muzzleFlashTexture = texture;
    return texture;
  }

  /**
   * Construye un conjunto de planos cruzados con la textura radial de fogonazo.
   */
  private createMuzzleFlashGroup(size: number): THREE.Group {
    const group = new THREE.Group();
    const flashMat = new THREE.MeshBasicMaterial({
      map: this.getMuzzleFlashTexture(),
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      alphaTest: 0.01,
      side: THREE.DoubleSide,
    });

    const p1 = new THREE.Mesh(new THREE.PlaneGeometry(size, size), flashMat);
    const p2 = new THREE.Mesh(new THREE.PlaneGeometry(size * 1.12, size * 0.78), flashMat);
    p2.rotation.y = Math.PI / 2;
    p2.position.z = -size * 0.25;
    const p3 = new THREE.Mesh(new THREE.PlaneGeometry(size * 0.85, size * 0.78), flashMat);
    p3.rotation.x = Math.PI / 2;
    p3.position.z = -size * 0.22;

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(size * 0.085, 8, 8),
      new THREE.MeshBasicMaterial({
        color: 0xfff5d6,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    group.add(p1, p2, p3, core);
    return group;
  }

  public dispose() {
    this.destroyed = true;
    void releaseCombatDisplayLock();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.cleanupListeners();
    this.muzzleFlashTexture?.dispose();
    this.luaRuntime?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.mountEl) {
      this.mountEl.removeChild(this.renderer.domElement);
    }
  }
}
