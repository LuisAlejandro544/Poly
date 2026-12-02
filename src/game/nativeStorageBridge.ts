/**
 * Puente de almacenamiento persistente nativo (Tauri v2 Android/Desktop) con respaldo web.
 * En el APK nativo guarda scripts Lua, colisiones, paquetes descargables (.glb/.ogg) y ajustes
 * directamente en disco (`app_data_dir/dlc/...`) mediante comandos Rust de Tauri.
 * En navegador web utiliza `localStorage` de forma transparente.
 */

import { invoke, isTauri } from '@tauri-apps/api/core';

export interface NativeStorageStats {
  backend: 'tauri-fs' | 'web-storage';
  basePath: string;
  fileCount: number;
  totalBytes: number;
}

const WEB_STORAGE_PREFIX = 'metropolitano_dlc_text:';

export function isNativeTauriRuntime(): boolean {
  try {
    return isTauri();
  } catch {
    return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
  }
}

export async function savePersistentText(relativePath: string, content: string): Promise<void> {
  if (isNativeTauriRuntime()) {
    try {
      await invoke<string>('save_dlc_text', { relativePath, content });
    } catch {
      // Continuar con respaldo localStorage si el canal nativo falla puntualmente
    }
  }
  try {
    window.localStorage.setItem(`${WEB_STORAGE_PREFIX}${relativePath}`, content);
  } catch {
    // Cuota llena o modo privado
  }
}

export async function loadPersistentText(relativePath: string): Promise<string | null> {
  if (isNativeTauriRuntime()) {
    try {
      const diskValue = await invoke<string | null>('load_dlc_text', { relativePath });
      if (diskValue !== null && diskValue !== undefined) {
        return diskValue;
      }
    } catch {
      // Respaldo a localStorage
    }
  }
  try {
    return window.localStorage.getItem(`${WEB_STORAGE_PREFIX}${relativePath}`);
  } catch {
    return null;
  }
}

export async function savePersistentBytes(relativePath: string, data: Uint8Array): Promise<number> {
  if (isNativeTauriRuntime()) {
    return await invoke<number>('save_dlc_bytes', {
      relativePath,
      bytes: Array.from(data),
    });
  }
  return data.byteLength;
}

export async function loadPersistentBytes(relativePath: string): Promise<Uint8Array | null> {
  if (!isNativeTauriRuntime()) return null;
  try {
    const raw = await invoke<number[] | null>('load_dlc_bytes', { relativePath });
    if (!raw) return null;
    return new Uint8Array(raw);
  } catch {
    return null;
  }
}

export async function clearPersistentSubdir(subdir: string): Promise<void> {
  if (isNativeTauriRuntime()) {
    try {
      await invoke<void>('delete_dlc_dir', { subdir });
    } catch {
      // Ignorar si no existe
    }
  }
  try {
    const prefix = `${WEB_STORAGE_PREFIX}${subdir}/`;
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(prefix)) {
        window.localStorage.removeItem(key);
      }
    }
  } catch {
    // Ignorar en modo privado
  }
}

export async function fetchNativeStorageStats(): Promise<NativeStorageStats> {
  if (isNativeTauriRuntime()) {
    try {
      return await invoke<NativeStorageStats>('get_storage_stats');
    } catch {
      // Fallback a estadísticas locales si el comando falla
    }
  }

  let fileCount = 0;
  let totalBytes = 0;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      if (key.startsWith('metropolitano_')) {
        const val = window.localStorage.getItem(key) ?? '';
        fileCount += 1;
        totalBytes += val.length * 2;
      }
    }
  } catch {
    // Ignorar
  }

  return {
    backend: 'web-storage',
    basePath: 'Almacenamiento Web Local',
    fileCount,
    totalBytes,
  };
}
