/**
 * Adaptador de capacidades móviles y Android APK (Tauri v2 / WebView / PWA).
 * Gestiona pantalla completa inmersiva, WakeLock para evitar suspensión de pantalla,
 * bloqueo de orientación horizontal en sesiones activas y feedback háptico.
 */

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

let activeWakeLock: WakeLockSentinelLike | null = null;

export function isTauriNativeApp(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function ensureImmersiveFullscreen(): Promise<void> {
  try {
    const docEl = document.documentElement as HTMLElement & {
      requestFullscreen?: (options?: { navigationUI?: 'hide' | 'show' | 'auto' }) => Promise<void>;
    };
    if (!document.fullscreenElement && typeof docEl.requestFullscreen === 'function') {
      await docEl.requestFullscreen({ navigationUI: 'hide' });
    }
  } catch {
    // En Tauri Android nativo, MainActivity.kt aplica modo inmersivo directamente
  }
}

export async function acquireCombatDisplayLock(): Promise<void> {
  await ensureImmersiveFullscreen();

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
