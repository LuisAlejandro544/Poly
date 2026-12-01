/**
 * Lógica pura y determinista de reglas de juego, balística de interfaz,
 * recarga de cargadores y cálculo de precisión/clasificación.
 * Desacoplada de DOM y WebGL para pruebas unitarias rápidas con node:test.
 */

import type { WeaponSpec, WeaponId } from '../lua/luaRuntime';
import type { WeaponAmmoState } from './types';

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
