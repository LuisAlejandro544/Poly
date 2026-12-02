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
const WEB_IDB_NAME = 'metropolitano_dlc_bin_v1';
const WEB_IDB_STORE = 'files';

function openWebBinaryDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(WEB_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(WEB_IDB_STORE)) {
          db.createObjectStore(WEB_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPutBytes(key: string, data: Uint8Array): Promise<void> {
  const db = await openWebBinaryDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(WEB_IDB_STORE, 'readwrite');
      tx.objectStore(WEB_IDB_STORE).put(data.slice().buffer, key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function idbGetBytes(key: string): Promise<Uint8Array | null> {
  const db = await openWebBinaryDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(WEB_IDB_STORE, 'readonly');
      const req = tx.objectStore(WEB_IDB_STORE).get(key);
      req.onsuccess = () => {
        const val = req.result as ArrayBuffer | Uint8Array | undefined;
        db.close();
        if (!val) {
          resolve(null);
        } else if (val instanceof Uint8Array) {
          resolve(val);
        } else {
          resolve(new Uint8Array(val));
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function idbDeletePrefix(prefix: string): Promise<void> {
  const db = await openWebBinaryDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(WEB_IDB_STORE, 'readwrite');
      const store = tx.objectStore(WEB_IDB_STORE);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        if (typeof cursor.key === 'string' && cursor.key.startsWith(prefix)) {
          cursor.delete();
        }
        cursor.continue();
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function idbStats(): Promise<{ fileCount: number; totalBytes: number }> {
  const db = await openWebBinaryDb();
  if (!db) return { fileCount: 0, totalBytes: 0 };
  return new Promise((resolve) => {
    let fileCount = 0;
    let totalBytes = 0;
    try {
      const tx = db.transaction(WEB_IDB_STORE, 'readonly');
      const req = tx.objectStore(WEB_IDB_STORE).openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        const val = cursor.value as ArrayBuffer | Uint8Array | undefined;
        fileCount += 1;
        totalBytes += val ? val.byteLength : 0;
        cursor.continue();
      };
      tx.oncomplete = () => {
        db.close();
        resolve({ fileCount, totalBytes });
      };
      tx.onerror = () => {
        db.close();
        resolve({ fileCount, totalBytes });
      };
    } catch {
      db.close();
      resolve({ fileCount: 0, totalBytes: 0 });
    }
  });
}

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
  await idbPutBytes(relativePath, data);
  return data.byteLength;
}

export async function loadPersistentBytes(relativePath: string): Promise<Uint8Array | null> {
  if (isNativeTauriRuntime()) {
    try {
      const raw = await invoke<number[] | null>('load_dlc_bytes', { relativePath });
      if (!raw) return null;
      return new Uint8Array(raw);
    } catch {
      return null;
    }
  }
  return await idbGetBytes(relativePath);
}

export async function clearPersistentSubdir(subdir: string): Promise<void> {
  if (isNativeTauriRuntime()) {
    try {
      await invoke<void>('delete_dlc_dir', { subdir });
    } catch {
      // Ignorar si no existe
    }
  }
  await idbDeletePrefix(`${subdir}/`);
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

  const binStats = await idbStats();
  fileCount += binStats.fileCount;
  totalBytes += binStats.totalBytes;

  return {
    backend: 'web-storage',
    basePath: 'Almacenamiento Web Local',
    fileCount,
    totalBytes,
  };
}
