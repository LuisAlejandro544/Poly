/**
 * Lógica pura y determinista de reglas de juego, balística de interfaz,
 * recarga de cargadores y cálculo de precisión/clasificación.
 * Desacoplada de DOM y WebGL para pruebas unitarias rápidas con node:test.
 */

import type { WeaponSpec, WeaponId } from '../lua/luaRuntime';
import type {
  FpsLimit,
  GameSettings,
  GraphicsQuality,
  ScreenState,
  WeaponAmmoState,
} from './types';

export interface GraphicsQualityProfile {
  quality: GraphicsQuality;
  pixelRatio: number;
  shadowsEnabled: boolean;
  shadowMapSize: 512 | 1024;
  shadowUpdateInterval: 1 | 2 | 3;
  dustVisible: boolean;
  maxCasings: number;
  maxTracers: number;
  fogDensity: number;
}

/**
 * Determina si el bucle continuo de renderizado 3D debe permanecer activo.
 * Detiene por completo GPU/CPU cuando la app está pausada, en segundo plano o cubierta por menús opacos.
 */
export function shouldRunRenderLoop(
  screenState: ScreenState,
  pageHidden: boolean,
  appSuspended: boolean
): boolean {
  if (pageHidden || appSuspended) return false;
  return screenState === 'title' || screenState === 'armory' || screenState === 'playing';
}

/**
 * Calcula el intervalo mínimo entre frames (en ms) según pantalla, límite de FPS y rasterizador.
 * En la pantalla de título limita el sobrevuelo a ~25 FPS para evitar calentar el dispositivo en reposo.
 */
export function getEffectiveFrameIntervalMs(
  screenState: ScreenState,
  fpsLimit: FpsLimit,
  isSoftwareGl: boolean
): number {
  if (isSoftwareGl) return 80;
  if (screenState === 'title') return 40;
  return fpsLimit === 30 ? 31.5 : 15.0;
}

export function computeWeaponSpread(
  spec: WeaponSpec,
  isMoving: boolean,
  isAds: boolean,
  recoilBloom: number
): number {
  const base = isAds ? spec.adsSpread : spec.baseSpread;
  const moveBonus = isMoving ? spec.moveSpread * (isAds ? 0.45 : 1.0) : 0;
  return Math.min(0.095, base + moveBonus + recoilBloom);
}

export function canStartReload(ammo: WeaponAmmoState, magSize: number, alreadyReloading: boolean): boolean {
  if (alreadyReloading) return false;
  if (ammo.mag >= magSize) return false;
  if (ammo.reserve <= 0) return false;
  return true;
}

export function applyReloadComplete(ammo: WeaponAmmoState, magSize: number): WeaponAmmoState {
  const needed = Math.max(0, magSize - ammo.mag);
  const transferred = Math.min(needed, ammo.reserve);
  return {
    mag: ammo.mag + transferred,
    reserve: ammo.reserve - transferred,
  };
}

export function consumeAmmo(ammo: WeaponAmmoState): { next: WeaponAmmoState; fired: boolean } {
  if (ammo.mag <= 0) {
    return { next: ammo, fired: false };
  }
  return {
    next: { mag: ammo.mag - 1, reserve: ammo.reserve },
    fired: true,
  };
}

export function computeAccuracyPercent(shotsFired: number, shotsHit: number): number {
  if (shotsFired <= 0) return 0;
  return Math.round(Math.min(100, (shotsHit / shotsFired) * 100));
}

export function formatMatchClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getNextWeaponId(current: WeaponId): WeaponId {
  return current === 'ak47' ? 'glock18' : 'ak47';
}

export function clampFpsLimit(value: number): FpsLimit {
  return value <= 45 ? 30 : 60;
}

export function getGraphicsQualityProfile(
  quality: GraphicsQuality,
  isSoftwareGl: boolean,
  devicePixelRatio = 1,
  isMobile = false
): GraphicsQualityProfile {
  const safeDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;

  if (isSoftwareGl) {
    return {
      quality,
      pixelRatio: 1,
      shadowsEnabled: false,
      shadowMapSize: 512,
      shadowUpdateInterval: 1,
      dustVisible: quality !== 'low',
      maxCasings: quality === 'low' ? 12 : quality === 'medium' ? 24 : 48,
      maxTracers: quality === 'low' ? 8 : quality === 'medium' ? 14 : 20,
      fogDensity: quality === 'low' ? 0.011 : 0.0085,
    };
  }

  if (quality === 'low') {
    return {
      quality: 'low',
      pixelRatio: Math.min(safeDpr, 0.85),
      shadowsEnabled: false,
      shadowMapSize: 512,
      shadowUpdateInterval: 1,
      dustVisible: false,
      maxCasings: 12,
      maxTracers: 8,
      fogDensity: 0.011,
    };
  }

  if (quality === 'medium') {
    return {
      quality: 'medium',
      pixelRatio: Math.min(safeDpr, isMobile ? 1.0 : 1.25),
      shadowsEnabled: true,
      shadowMapSize: 1024,
      shadowUpdateInterval: 3,
      dustVisible: true,
      maxCasings: 24,
      maxTracers: 14,
      fogDensity: 0.0085,
    };
  }

  return {
    quality: 'high',
    pixelRatio: Math.min(safeDpr, isMobile ? 1.5 : 2),
    shadowsEnabled: true,
    shadowMapSize: 1024,
    shadowUpdateInterval: isMobile ? 2 : 1,
    dustVisible: true,
    maxCasings: 48,
    maxTracers: 20,
    fogDensity: 0.008,
  };
}

export function sanitizeGameSettings(
  raw: Partial<GameSettings> | null | undefined,
  defaults: GameSettings
): GameSettings {
  if (!raw || typeof raw !== 'object') return { ...defaults };

  const sensitivity =
    typeof raw.sensitivity === 'number' && Number.isFinite(raw.sensitivity)
      ? Math.max(0.3, Math.min(2.5, raw.sensitivity))
      : defaults.sensitivity;
  const fov =
    typeof raw.fov === 'number' && Number.isFinite(raw.fov)
      ? Math.round(Math.max(60, Math.min(95, raw.fov)))
      : defaults.fov;
  const botsPerTeam =
    typeof raw.botsPerTeam === 'number' && Number.isFinite(raw.botsPerTeam)
      ? Math.round(Math.max(2, Math.min(6, raw.botsPerTeam)))
      : defaults.botsPerTeam;
  const targetScore =
    typeof raw.targetScore === 'number' && Number.isFinite(raw.targetScore)
      ? Math.round(Math.max(10, Math.min(40, raw.targetScore)))
      : defaults.targetScore;
  const volume =
    typeof raw.volume === 'number' && Number.isFinite(raw.volume)
      ? Math.max(0, Math.min(1, raw.volume))
      : defaults.volume;
  const touchMode =
    raw.touchMode === 'auto' || raw.touchMode === 'always' || raw.touchMode === 'off'
      ? raw.touchMode
      : defaults.touchMode;
  const graphicsQuality =
    raw.graphicsQuality === 'low' ||
    raw.graphicsQuality === 'medium' ||
    raw.graphicsQuality === 'high'
      ? raw.graphicsQuality
      : defaults.graphicsQuality;
  const fpsLimit =
    typeof raw.fpsLimit === 'number' && Number.isFinite(raw.fpsLimit)
      ? clampFpsLimit(raw.fpsLimit)
      : defaults.fpsLimit;

  return {
    sensitivity,
    fov,
    botsPerTeam,
    targetScore,
    volume,
    touchMode,
    graphicsQuality,
    fpsLimit,
  };
}

export type AlphaReleaseCategory = 'wasm' | 'web' | 'models' | 'audio';

export interface AlphaReleaseManifestFile {
  assetName: string;
  logicalPath: string;
  bytes: number;
  sha256: string | null;
}

export interface AlphaReleaseManifest {
  tag: string;
  commitSha: string | null;
  builtAt: string | null;
  files: AlphaReleaseManifestFile[];
}

export function isSafeAlphaLogicalPath(logicalPath: string): boolean {
  if (!logicalPath || logicalPath.startsWith('/') || logicalPath.includes('..') || logicalPath.includes('\\')) {
    return false;
  }
  return /^(wasm\/[a-zA-Z0-9_.-]+\.wasm|web\/[a-zA-Z0-9_.-]+\.(js|css)|models\/[a-zA-Z0-9_.-]+\.glb|audio\/[a-zA-Z0-9_.-]+\.ogg)$/.test(
    logicalPath
  );
}

export function getAlphaCategoryFromPath(logicalPath: string): AlphaReleaseCategory | null {
  if (logicalPath.startsWith('wasm/') && logicalPath.endsWith('.wasm')) return 'wasm';
  if (logicalPath.startsWith('web/') && (logicalPath.endsWith('.js') || logicalPath.endsWith('.css'))) {
    return 'web';
  }
  if (logicalPath.startsWith('models/') && logicalPath.endsWith('.glb')) return 'models';
  if (logicalPath.startsWith('audio/') && logicalPath.endsWith('.ogg')) return 'audio';
  return null;
}

export function parseAlphaReleaseManifest(rawJson: string): AlphaReleaseManifest | null {
  try {
    const data = JSON.parse(rawJson) as Partial<AlphaReleaseManifest>;
    if (!data || typeof data !== 'object' || !Array.isArray(data.files)) {
      return null;
    }

    const files: AlphaReleaseManifestFile[] = [];
    for (const item of data.files) {
      if (!item || typeof item !== 'object') continue;
      const assetName = typeof item.assetName === 'string' ? item.assetName.trim() : '';
      const logicalPath = typeof item.logicalPath === 'string' ? item.logicalPath.trim() : '';
      const bytes = typeof item.bytes === 'number' && Number.isFinite(item.bytes) && item.bytes > 0 ? item.bytes : 0;
      const sha256 = typeof item.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(item.sha256) ? item.sha256 : null;

      if (!assetName || assetName.includes('/') || assetName.includes('..')) continue;
      if (!isSafeAlphaLogicalPath(logicalPath)) continue;

      files.push({ assetName, logicalPath, bytes, sha256 });
    }

    if (files.length === 0) return null;

    return {
      tag: typeof data.tag === 'string' && data.tag ? data.tag : 'alpha-latest',
      commitSha: typeof data.commitSha === 'string' && data.commitSha ? data.commitSha : null,
      builtAt: typeof data.builtAt === 'string' && data.builtAt ? data.builtAt : null,
      files,
    };
  } catch {
    return null;
  }
}

export function isAllowedGithubReleaseUrl(urlString: string): boolean {
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (host === 'github.com') {
      return parsed.pathname.startsWith('/LuisAlejandro544/Poly/releases/');
    }
    if (host === 'api.github.com') {
      return parsed.pathname.startsWith('/repos/LuisAlejandro544/Poly/releases');
    }
    return (
      host === 'objects.githubusercontent.com' ||
      host === 'release-assets.githubusercontent.com'
    );
  } catch {
    return false;
  }
}

export function formatBytesLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
