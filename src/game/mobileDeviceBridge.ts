/**
 * Adaptador de capacidades móviles y Android APK (Tauri v2 / WebView).
 * Gestiona WakeLock para evitar suspensión de pantalla en combate,
 * bloqueo de orientación horizontal en sesiones activas y feedback háptico opcional.
 */

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

let activeWakeLock: WakeLockSentinelLike | null = null;

export function isTauriNativeApp(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function acquireCombatDisplayLock(): Promise<void> {
  // 1. Mantener la pantalla encendida durante partidas (usa permiso WAKE_LOCK en APK)
  try {
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };
    if (nav.wakeLock && !activeWakeLock) {
      activeWakeLock = await nav.wakeLock.request('screen');
    }
  } catch {
    // No soportado o denegado por política del navegador/WebView
  }

  // 2. Intentar bloquear orientación horizontal en móvil/APK
  try {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (orientation: 'landscape') => Promise<void>;
    };
    if (orientation && typeof orientation.lock === 'function') {
      await orientation.lock('landscape');
    }
  } catch {
    // Android WebView ya fuerza sensorLandscape desde AndroidManifest.xml
  }
}

export async function releaseCombatDisplayLock(): Promise<void> {
  try {
    if (activeWakeLock) {
      await activeWakeLock.release();
      activeWakeLock = null;
    }
  } catch {
    activeWakeLock = null;
  }
}

export function triggerTacticalVibration(patternMs: number | number[]): void {
  try {
    if ('vibrate' in navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate(patternMs);
    }
  } catch {
    // Ignorar en entornos sin soporte háptico
  }
}
