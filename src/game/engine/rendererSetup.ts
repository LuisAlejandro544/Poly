/**
 * Módulo de inicialización de renderizado Three.js, iluminación PBR y perfiles gráficos.
 * Encapsula:
 * - Detección de WebGL por software (SwiftShader / llvmpipe) para evitar bloqueos de GPU virtual.
 * - Creación de WebGLRenderer, PerspectiveCamera, RoomEnvironment, luces y niebla.
 * - Aplicación dinámica del perfil de calidad (Baja/Media/Alta) y sincronización afterDraw.
 */

import * as THREE from 'three';
import { getGraphicsQualityProfile, type GraphicsQualityProfile } from '../rules';
import type { GameSettings } from '../types';
import { createSkyAtmosphere, type SkyAtmosphereHandle } from './skyAtmosphere';

export interface RendererSetupResult {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  sunLight: THREE.DirectionalLight;
  muzzleLight: THREE.PointLight;
  skyAtmosphere: SkyAtmosphereHandle;
  isSoftwareGl: boolean;
  isMobile: boolean;
}

/**
 * Detecta si la app corre en un entorno móvil / WebView táctil para aplicar límites térmicos de GPU.
 */
export function detectMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isMobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const isCoarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return isMobileUa || isCoarsePointer;
}

/**
 * Sondea el contexto WebGL2 para detectar si se ejecuta sobre un rasterizador por software.
 */
export function detectSoftwareGl(): boolean {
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

/**
 * Inicializa WebGLRenderer, Scene, Camera, RoomEnvironment PBR y luces direccionales/hemisféricas.
 */
export function createFpsRendererAndScene(
  mountEl: HTMLElement,
  fov: number
): RendererSetupResult {
  const isSoftwareGl = detectSoftwareGl();
  const isMobile = detectMobileDevice();

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl && !isMobile,
    powerPreference: isMobile ? 'default' : 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, isMobile ? 1 : 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = isMobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.setSize(
    mountEl.clientWidth || window.innerWidth,
    mountEl.clientHeight || window.innerHeight
  );

  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.dataset.testid = 'fps-canvas';
  mountEl.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  // Niebla atmosférica cálida alineada al horizonte del domo celeste
  scene.fog = new THREE.FogExp2(0xc4b099, 0.0085);

  const aspect =
    (mountEl.clientWidth || window.innerWidth) /
    Math.max(1, mountEl.clientHeight || window.innerHeight);
  const camera = new THREE.PerspectiveCamera(fov, aspect, 0.05, 240);
  scene.add(camera);

  // Sol de tarde en ángulo medio para proyectar sombras largas y nítidas en calles y vehículos
  const sun = new THREE.DirectionalLight(0xffe5bd, 2.9);
  sun.position.set(34, 28, 22);
  sun.castShadow = !isSoftwareGl;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 4;
  sun.shadow.camera.far = 115;
  const d = 38;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d;
  sun.shadow.camera.bottom = -d;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);

  // Cielo visible procedural + cubemap IBL horneado desde el cielo para reflejos reales en armas y carros
  const skyAtmosphere = createSkyAtmosphere(renderer, scene, sun.position);

  // Luz hemisférica cielo azul / rebote suelo cálido (balanceada para mantener sombras con profundidad)
  const hemi = new THREE.HemisphereLight(0x7bb4eb, 0x3b3026, 0.48);
  scene.add(hemi);

  const rim = new THREE.DirectionalLight(0x70a8e6, 0.36);
  rim.position.set(-28, 16, -26);
  scene.add(rim);

  // Única PointLight compartida para fogonazos (reduce 4x el costo de shaders PBR frente a 1 luz por arma)
  const muzzleLight = new THREE.PointLight(0xffaa33, 0, 7);
  scene.add(muzzleLight);

  return {
    renderer,
    scene,
    camera,
    sunLight: sun,
    muzzleLight,
    skyAtmosphere,
    isSoftwareGl,
    isMobile,
  };
}

/**
 * Aplica la configuración de calidad gráfica sobre el renderer, mapa de sombras y niebla.
 * Retorna el perfil resuelto y el nuevo tamaño de shadowMap utilizado.
 */
export function applyGraphicsProfileToRenderer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  sunLight: THREE.DirectionalLight | null,
  mountEl: HTMLElement,
  settings: GameSettings,
  isSoftwareGl: boolean,
  isMobile: boolean,
  lastShadowMapSize: number
): { profile: GraphicsQualityProfile; shadowMapSize: number } {
  const profile = getGraphicsQualityProfile(
    settings.graphicsQuality,
    isSoftwareGl,
    window.devicePixelRatio || 1,
    isMobile
  );

  renderer.setPixelRatio(profile.pixelRatio);
  renderer.shadowMap.enabled = profile.shadowsEnabled;
  renderer.shadowMap.autoUpdate = profile.shadowsEnabled && profile.shadowUpdateInterval <= 1;
  const w = mountEl.clientWidth || window.innerWidth;
  const h = Math.max(1, mountEl.clientHeight || window.innerHeight);
  renderer.setSize(w, h);

  let nextShadowSize = lastShadowMapSize;
  if (sunLight) {
    sunLight.castShadow = profile.shadowsEnabled;
    if (lastShadowMapSize !== profile.shadowMapSize) {
      nextShadowSize = profile.shadowMapSize;
      sunLight.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
        sunLight.shadow.map = null;
      }
    }
    renderer.shadowMap.needsUpdate = profile.shadowsEnabled;
  }

  if (scene.fog instanceof THREE.FogExp2) {
    scene.fog.density = profile.fogDensity;
  }

  return { profile, shadowMapSize: nextShadowSize };
}

/**
 * Sincroniza el siguiente frame en software WebGL usando fenceSync para evitar saturar la CPU.
 */
export function waitForSoftwareGlFrame(
  renderer: THREE.WebGLRenderer,
  isDestroyed: () => boolean,
  scheduleTimer: (id: number) => void,
  cb: () => void
): void {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const poll = () => {
    if (isDestroyed()) return;
    const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
    if (state === gl.UNSIGNALED) {
      scheduleTimer(window.setTimeout(poll, 5));
    } else {
      if (sync) gl.deleteSync(sync);
      scheduleTimer(window.setTimeout(cb, 80));
    }
  };
  scheduleTimer(window.setTimeout(poll, 5));
}
