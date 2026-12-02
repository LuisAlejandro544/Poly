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
  WeaponAmmoState,
} from './types';

export interface GraphicsQualityProfile {
  quality: GraphicsQuality;
  pixelRatio: number;
  shadowsEnabled: boolean;
  shadowMapSize: 512 | 1024;
  dustVisible: boolean;
  maxCasings: number;
  maxTracers: number;
  fogDensity: number;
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
  devicePixelRatio = 1
): GraphicsQualityProfile {
  const safeDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;

  if (isSoftwareGl) {
    return {
      quality,
      pixelRatio: 1,
      shadowsEnabled: false,
      shadowMapSize: 512,
      dustVisible: quality !== 'low',
      maxCasings: quality === 'low' ? 12 : quality === 'medium' ? 24 : 48,
      maxTracers: quality === 'low' ? 8 : quality === 'medium' ? 14 : 20,
      fogDensity: quality === 'low' ? 0.016 : 0.0135,
    };
  }

  if (quality === 'low') {
    return {
      quality: 'low',
      pixelRatio: Math.min(safeDpr, 0.85),
      shadowsEnabled: false,
      shadowMapSize: 512,
      dustVisible: false,
      maxCasings: 12,
      maxTracers: 8,
      fogDensity: 0.016,
    };
  }

  if (quality === 'medium') {
    return {
      quality: 'medium',
      pixelRatio: Math.min(safeDpr, 1.25),
      shadowsEnabled: true,
      shadowMapSize: 512,
      dustVisible: true,
      maxCasings: 24,
      maxTracers: 14,
      fogDensity: 0.0135,
    };
  }

  return {
    quality: 'high',
    pixelRatio: Math.min(safeDpr, 2),
    shadowsEnabled: true,
    shadowMapSize: 1024,
    dustVisible: true,
    maxCasings: 48,
    maxTracers: 20,
    fogDensity: 0.0135,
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
