/**
 * Persistencia de configuración del motor (calidad gráfica, límite de FPS, sensibilidad, FOV, etc.).
 * Sincroniza instantáneamente con localStorage y respalda en disco nativo Tauri (`settings.json`)
 * para conservar ajustes en el APK Android aunque se limpie la caché temporal.
 */

import { loadPersistentText, savePersistentText } from './nativeStorageBridge';
import { sanitizeGameSettings } from './rules';
import type { GameSettings } from './types';

const SETTINGS_WEB_KEY = 'metropolitano_settings_v1';
const SETTINGS_NATIVE_PATH = 'settings.json';

export function loadSettingsSync(defaults: GameSettings): GameSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_WEB_KEY);
    if (!raw) return { ...defaults };
    return sanitizeGameSettings(JSON.parse(raw) as Partial<GameSettings>, defaults);
  } catch {
    return { ...defaults };
  }
}

export async function hydrateSettingsFromNativeDisk(
  defaults: GameSettings
): Promise<GameSettings> {
  const syncFallback = loadSettingsSync(defaults);
  try {
    const raw = await loadPersistentText(SETTINGS_NATIVE_PATH);
    if (!raw) return syncFallback;
    const hydrated = sanitizeGameSettings(JSON.parse(raw) as Partial<GameSettings>, defaults);
    window.localStorage.setItem(SETTINGS_WEB_KEY, JSON.stringify(hydrated));
    return hydrated;
  } catch {
    return syncFallback;
  }
}

export function savePersistedSettings(next: GameSettings): void {
  const serialized = JSON.stringify(next);
  try {
    window.localStorage.setItem(SETTINGS_WEB_KEY, serialized);
  } catch {
    // Ignorar en modo privado
  }
  void savePersistentText(SETTINGS_NATIVE_PATH, serialized);
}
