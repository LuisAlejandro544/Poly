/**
 * Lógica pura y determinista de reglas de juego, balística de interfaz,
 * recarga de cargadores y cálculo de precisión/clasificación.
 * Desacoplada de DOM y WebGL para pruebas unitarias rápidas con node:test.
 */

import type { WeaponSpec, WeaponId } from '../lua/luaRuntime';
import type {
  BotDifficulty,
  ConquestFaction,
  FpsLimit,
  GameMode,
  GameSettings,
  GraphicsQuality,
  PlayerStance,
  ScreenState,
  SectorId,
  SectorState,
  WalkableSurface,
  WeaponAmmoState,
} from './types';

export interface BotDifficultyProfile {
  id: BotDifficulty;
  label: string;
  description: string;
  accuracy: number;
  reactionSec: number;
  turnSpeedRad: number;
  damageScale: number;
  coverHpThreshold: number;
}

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
  return (
    screenState === 'title' ||
    screenState === 'match-setup' ||
    screenState === 'armory' ||
    screenState === 'playing'
  );
}

/**
 * Calcula el intervalo mínimo entre frames (en ms) según pantalla, límite de FPS y rasterizador.
 * En título y configuración previa limita el sobrevuelo a ~25 FPS para evitar calentar el dispositivo.
 */
export function getEffectiveFrameIntervalMs(
  screenState: ScreenState,
  fpsLimit: FpsLimit,
  isSoftwareGl: boolean
): number {
  if (isSoftwareGl) return 80;
  if (screenState === 'title' || screenState === 'match-setup') return 40;
  return fpsLimit === 30 ? 31.5 : 15.0;
}

export function computeWeaponSpread(
  spec: WeaponSpec,
  isMoving: boolean,
  isAds: boolean,
  recoilBloom: number,
  stance: PlayerStance = 'stand'
): number {
  const stanceFactor = stance === 'prone' ? 0.56 : stance === 'crouch' ? 0.78 : 1.0;
  const base = (isAds ? spec.adsSpread : spec.baseSpread) * (isAds ? 1.0 : stanceFactor);
  const moveBonus = isMoving ? spec.moveSpread * (isAds ? 0.45 : 1.0) * stanceFactor : 0;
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

/**
 * Restaura munición completa (cargador + reserva máxima) para todas las armas cargadas en Lua.
 */
export function createFullAmmoState(
  weapons: Record<WeaponId, Pick<WeaponSpec, 'magSize' | 'reserveMax'>>
): Record<WeaponId, WeaponAmmoState> {
  const result: Record<WeaponId, WeaponAmmoState> = {};
  for (const [id, spec] of Object.entries(weapons)) {
    if (!spec) continue;
    result[id] = { mag: spec.magSize, reserve: spec.reserveMax };
  }
  return result;
}

/**
 * Perfiles calibrados de inteligencia, reacción humana, giro y puntería para bots.
 */
export function getBotDifficultyProfile(
  difficulty: BotDifficulty,
  baseLuaAccuracy = 0.46
): BotDifficultyProfile {
  const safeBase = Number.isFinite(baseLuaAccuracy)
    ? Math.max(0.15, Math.min(0.85, baseLuaAccuracy))
    : 0.46;

  switch (difficulty) {
    case 'recruit':
      return {
        id: 'recruit',
        label: 'Recluta',
        description: 'Reacción lenta, ráfagas cortas imprecisas y menor presión táctica.',
        accuracy: Math.max(0.16, Math.min(0.45, safeBase * 0.56)),
        reactionSec: 0.48,
        turnSpeedRad: 5.4,
        damageScale: 0.72,
        coverHpThreshold: 32,
      };
    case 'veteran':
      return {
        id: 'veteran',
        label: 'Veterano',
        description: 'Flanquean agresivamente, buscan cobertura al ser dañados y disparan con precisión.',
        accuracy: Math.max(0.35, Math.min(0.78, safeBase * 1.32)),
        reactionSec: 0.21,
        turnSpeedRad: 9.6,
        damageScale: 1.12,
        coverHpThreshold: 52,
      };
    case 'elite':
      return {
        id: 'elite',
        label: 'Élite',
        description: 'Reacción rápida, giro veloz hacia disparos, ráfagas letales y uso constante de cobertura.',
        accuracy: Math.max(0.48, Math.min(0.9, safeBase * 1.65)),
        reactionSec: 0.13,
        turnSpeedRad: 12.6,
        damageScale: 1.28,
        coverHpThreshold: 58,
      };
    case 'tactical':
    default:
      return {
        id: 'tactical',
        label: 'Táctico',
        description: 'Comportamiento humano equilibrado: cobertura, flanqueo y ráfagas controladas.',
        accuracy: Math.max(0.24, Math.min(0.68, safeBase * 0.96)),
        reactionSec: 0.3,
        turnSpeedRad: 7.4,
        damageScale: 0.96,
        coverHpThreshold: 44,
      };
  }
}

/**
 * Evalúa la altura exacta de una superficie plana o rampa inclinada en (x, z).
 */
export function sampleWalkableSurfaceHeight(
  surface: WalkableSurface,
  x: number,
  z: number,
  margin = 0.24
): number | null {
  if (
    x < surface.minX - margin ||
    x > surface.maxX + margin ||
    z < surface.minZ - margin ||
    z > surface.maxZ + margin
  ) {
    return null;
  }

  if (surface.slopeAxis === 'flat') {
    return surface.yStart;
  }

  if (surface.slopeAxis === 'x') {
    const span = Math.max(0.01, surface.maxX - surface.minX);
    const t = Math.max(0, Math.min(1, (x - surface.minX) / span));
    return surface.yStart + (surface.yEnd - surface.yStart) * t;
  }

  const span = Math.max(0.01, surface.maxZ - surface.minZ);
  const t = Math.max(0, Math.min(1, (z - surface.minZ) / span));
  return surface.yStart + (surface.yEnd - surface.yStart) * t;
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

export function getNextWeaponId(
  current: WeaponId,
  orderedIds: WeaponId[] = ['ak47', 'mp40', 'awm', 'glock18']
): WeaponId {
  const list = orderedIds.length > 0 ? orderedIds : ['ak47', 'glock18'];
  const idx = list.indexOf(current);
  if (idx < 0) return list[0];
  return list[(idx + 1) % list.length];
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
  const legacyBots =
    typeof raw.botsPerTeam === 'number' && Number.isFinite(raw.botsPerTeam)
      ? Math.round(Math.max(1, Math.min(6, raw.botsPerTeam)))
      : null;
  const alliesCount =
    typeof raw.alliesCount === 'number' && Number.isFinite(raw.alliesCount)
      ? Math.round(Math.max(0, Math.min(6, raw.alliesCount)))
      : (legacyBots ?? defaults.alliesCount);
  const hostilesCount =
    typeof raw.hostilesCount === 'number' && Number.isFinite(raw.hostilesCount)
      ? Math.round(Math.max(1, Math.min(8, raw.hostilesCount)))
      : (legacyBots !== null ? Math.min(8, legacyBots + 1) : defaults.hostilesCount);
  const botDifficulty: BotDifficulty =
    raw.botDifficulty === 'recruit' ||
    raw.botDifficulty === 'tactical' ||
    raw.botDifficulty === 'veteran' ||
    raw.botDifficulty === 'elite'
      ? raw.botDifficulty
      : defaults.botDifficulty;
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

  const gameMode: GameMode =
    raw.gameMode === 'conquest64' ? 'conquest64' : 'skirmish';
  const rawPrimary = typeof raw.conquestPrimaryWeapon === 'string' ? raw.conquestPrimaryWeapon.trim() : '';
  const conquestPrimaryWeapon =
    rawPrimary && rawPrimary !== 'glock18'
      ? rawPrimary
      : defaults.conquestPrimaryWeapon;

  return {
    gameMode,
    conquestPrimaryWeapon,
    sensitivity,
    fov,
    alliesCount,
    hostilesCount,
    botDifficulty,
    targetScore,
    volume,
    touchMode,
    graphicsQuality,
    fpsLimit,
  };
}

/**
 * Devuelve los puntos disponibles donde puede reaparecer el jugador en Modo Conquista 64vs64:
 * - Invasor: siempre dispone de E (flota anfibia inexpugnable) + cualquier sector A1..D2 capturado.
 * - Defensor: cualquier sector A1..D2 bajo su control; si pierde A1..C2, D1 y D2 quedan como
 *   sus únicos puntos posibles de reaparición. Nunca puede aparecer en E.
 */
export function getAvailableSpawnSectors(
  sectors: readonly SectorState[],
  faction: ConquestFaction
): SectorId[] {
  const result: SectorId[] = [];
  for (const s of sectors) {
    if (s.lockedUncapturable) {
      if (faction === 'invader' && s.owner === 'invader') {
        result.push(s.id);
      }
      continue;
    }
    if (s.owner === faction) {
      result.push(s.id);
    }
  }
  return result;
}

/**
 * Actualiza el progreso de captura de un sector según la diferencia de soldados vivos dentro del radio.
 * El punto E (lockedUncapturable) permanece inexpugnable para los invasores.
 */
export function stepSectorCapture(
  sector: SectorState,
  defenderBodies: number,
  invaderBodies: number,
  dt: number
): SectorState {
  if (sector.lockedUncapturable) {
    return {
      ...sector,
      owner: 'invader',
      captureProgress: 1,
    };
  }

  const diff = invaderBodies - defenderBodies;
  let nextProgress = sector.captureProgress;
  let nextOwner = sector.owner;

  if (diff !== 0) {
    const captureRate = 0.085 * Math.min(4, Math.abs(diff)) * Math.sign(diff);
    nextProgress = Math.max(-1, Math.min(1, sector.captureProgress + captureRate * dt));
    if (nextProgress >= 0.92) {
      nextOwner = 'invader';
      nextProgress = 1;
    } else if (nextProgress <= -0.92) {
      nextOwner = 'defender';
      nextProgress = -1;
    } else if (Math.abs(nextProgress) < 0.15) {
      nextOwner = 'neutral';
    }
  }

  if (nextProgress === sector.captureProgress && nextOwner === sector.owner) {
    return sector;
  }

  return {
    ...sector,
    owner: nextOwner,
    captureProgress: nextProgress,
  };
}

/**
 * Evalúa la condición de victoria en Guerra de Trincheras 64vs64:
 * - Si los invasores capturan todos los sectores A1..D2 -> victoria invasora.
 * - Si un bando alcanza la puntuación máxima (6000 puntos) -> victoria por puntos.
 */
export function checkConquestVictory(
  sectors: readonly SectorState[],
  defenderScore: number,
  invaderScore: number,
  maxScore = 6000
): ConquestFaction | null {
  const capturable = sectors.filter((s) => !s.lockedUncapturable);
  if (capturable.length > 0 && capturable.every((s) => s.owner === 'invader')) {
    return 'invader';
  }
  const defReached = defenderScore >= maxScore;
  const invReached = invaderScore >= maxScore;
  if (defReached && !invReached) return 'defender';
  if (invReached && !defReached) return 'invader';
  if (defReached && invReached) {
    if (invaderScore !== defenderScore) {
      return invaderScore > defenderScore ? 'invader' : 'defender';
    }
    const defFlags = capturable.filter((s) => s.owner === 'defender').length;
    const invFlags = capturable.filter((s) => s.owner === 'invader').length;
    return invFlags > defFlags ? 'invader' : 'defender';
  }
  return null;
}

export type AlphaReleaseCategory = 'wasm' | 'web' | 'models' | 'audio' | 'scripts';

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
  return /^(wasm\/[a-zA-Z0-9_.-]+\.wasm|web\/[a-zA-Z0-9_.-]+\.(js|css)|models\/[a-zA-Z0-9_.-]+\.glb|audio\/[a-zA-Z0-9_.-]+\.ogg|scripts\/[a-zA-Z0-9_.-]+\.lua|config\/[a-zA-Z0-9_.-]+\.json)$/.test(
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
  if (
    (logicalPath.startsWith('scripts/') && logicalPath.endsWith('.lua')) ||
    (logicalPath.startsWith('config/') && logicalPath.endsWith('.json'))
  ) {
    return 'scripts';
  }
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
