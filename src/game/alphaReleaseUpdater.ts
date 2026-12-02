/**
 * Gestor de descargas experimentales desde GitHub Releases (Pre-release `alpha-latest`).
 * Permite descargar binarios compilados por GitHub Actions (`tactical_core_bg.wasm`,
 * bundle React `alpha-app.js/css`, scripts Lua, modelos `.glb` y audios `.ogg`) desde
 * `https://github.com/LuisAlejandro544/Poly/releases/tag/alpha-latest`,
 * validando cabeceras y persistiendo en disco nativo (Tauri v2 APK) o IndexedDB web.
 */

import {
  clearPersistentSubdir,
  loadPersistentBytes,
  loadPersistentText,
  savePersistentBytes,
  savePersistentText,
} from './nativeStorageBridge';
import {
  getAlphaCategoryFromPath,
  isAllowedGithubReleaseUrl,
  isSafeAlphaLogicalPath,
  parseAlphaReleaseManifest,
  type AlphaReleaseCategory,
  type AlphaReleaseManifest,
} from './rules';

export const ALPHA_RELEASE_TAG = 'alpha-latest';
export const ALPHA_RELEASE_PAGE_URL =
  'https://github.com/LuisAlejandro544/Poly/releases/tag/alpha-latest';
export const ALPHA_RELEASE_DOWNLOAD_BASE =
  'https://github.com/LuisAlejandro544/Poly/releases/download/alpha-latest';
export const ALPHA_RELEASE_API_URL =
  'https://api.github.com/repos/LuisAlejandro544/Poly/releases/tags/alpha-latest';

const STORAGE_KEY = 'metropolitano_alpha_release_v1';
const NATIVE_META_PATH = 'alpha-release/state.json';
const NATIVE_DIR_PREFIX = 'alpha-release';

export interface AlphaReleaseState {
  acceptedTerms: boolean;
  enabled: boolean;
  lastSyncIso: string | null;
  lastCommitSha: string | null;
  releaseTitle: string | null;
  lastError: string | null;
  installedFiles: string[];
  installedBytes: number;
  fileHashes: Record<string, string>;
}

export interface AlphaReleaseRemoteInfo {
  tag: string;
  title: string;
  publishedAt: string | null;
  assetCount: number;
  totalBytes: number;
}

export interface AlphaReleaseProgress {
  completed: number;
  total: number;
  currentFile: string;
}

export interface AlphaPreBootSyncReport {
  checked: boolean;
  downloadedCount: number;
  skippedCount: number;
  wasmChanged: boolean;
  webChanged: boolean;
  scriptsChanged: boolean;
  commitSha: string | null;
  warning: string | null;
}

const DEFAULT_STATE: AlphaReleaseState = {
  acceptedTerms: false,
  enabled: false,
  lastSyncIso: null,
  lastCommitSha: null,
  releaseTitle: null,
  lastError: null,
  installedFiles: [],
  installedBytes: 0,
  fileHashes: {},
};

interface AndroidHttpBridge {
  fetchBase64: (requestId: string, urlString: string) => void;
}

type PendingHttpResolver = {
  resolve: (bytes: Uint8Array) => void;
  reject: (err: Error) => void;
  timer: number;
};

const pendingNativeHttp = new Map<string, PendingHttpResolver>();

function ensureAndroidHttpCallbackRegistered() {
  const win = window as Window & {
    __METROPOLITANO_ON_HTTP_RESULT__?: (
      requestId: string,
      ok: boolean,
      status: number,
      payload: string
    ) => void;
  };
  if (win.__METROPOLITANO_ON_HTTP_RESULT__) return;
  win.__METROPOLITANO_ON_HTTP_RESULT__ = (requestId, ok, status, payload) => {
    const entry = pendingNativeHttp.get(requestId);
    if (!entry) return;
    pendingNativeHttp.delete(requestId);
    window.clearTimeout(entry.timer);
    if (!ok) {
      entry.reject(new Error(`Error HTTP nativo (${status}): ${payload}`));
      return;
    }
    try {
      const binStr = atob(payload);
      const out = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) {
        out[i] = binStr.charCodeAt(i);
      }
      entry.resolve(out);
    } catch (err) {
      entry.reject(err instanceof Error ? err : new Error(String(err)));
    }
  };
}

export function hasAndroidNativeHttpBridge(): boolean {
  const win = window as Window & { MetropolitanoNativeHttp?: AndroidHttpBridge };
  return Boolean(win.MetropolitanoNativeHttp && typeof win.MetropolitanoNativeHttp.fetchBase64 === 'function');
}

async function fetchUrlBytes(url: string, timeoutMs = 45000): Promise<Uint8Array> {
  if (!isAllowedGithubReleaseUrl(url)) {
    throw new Error(`URL bloqueada por política Alpha Release: ${url}`);
  }

  const win = window as Window & { MetropolitanoNativeHttp?: AndroidHttpBridge };
  if (win.MetropolitanoNativeHttp && typeof win.MetropolitanoNativeHttp.fetchBase64 === 'function') {
    ensureAndroidHttpCallbackRegistered();
    const requestId = `ar_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    return await new Promise<Uint8Array>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        pendingNativeHttp.delete(requestId);
        reject(new Error('Tiempo de espera agotado descargando desde GitHub Releases.'));
      }, timeoutMs);
      pendingNativeHttp.set(requestId, { resolve, reject, timer });
      win.MetropolitanoNativeHttp!.fetchBase64(requestId, url);
    });
  }

  let res: Response;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const abortTimer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    res = await fetch(url, { cache: 'no-store', signal: controller?.signal });
  } catch {
    throw new Error(
      'El navegador web bloqueó la descarga directa por CORS de GitHub Releases. Esta función descarga directamente dentro del APK de Android.'
    );
  } finally {
    if (abortTimer !== null) window.clearTimeout(abortTimer);
  }
  if (!res.ok) {
    throw new Error(`No se encontró el archivo en alpha-latest (HTTP ${res.status}).`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

function validateBinaryMagicHeader(logicalPath: string, bytes: Uint8Array): boolean {
  if (bytes.byteLength < 4) return false;
  if (logicalPath.endsWith('.wasm')) {
    return bytes.byteLength >= 8 && bytes[0] === 0x00 && bytes[1] === 0x61 && bytes[2] === 0x73 && bytes[3] === 0x6d;
  }
  if (logicalPath.endsWith('.glb')) {
    return bytes.byteLength >= 8 && bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46;
  }
  if (logicalPath.endsWith('.ogg')) {
    return bytes.byteLength >= 8 && bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53;
  }
  if (logicalPath.endsWith('.js') || logicalPath.endsWith('.css') || logicalPath.endsWith('.lua')) {
    const sample = new TextDecoder('utf-8').decode(bytes.subarray(0, Math.min(256, bytes.byteLength))).trimStart().toLowerCase();
    return sample.length > 0 && !sample.startsWith('<!doctype html') && !sample.startsWith('<html');
  }
  if (logicalPath.endsWith('.json')) {
    try {
      const parsed = JSON.parse(new TextDecoder('utf-8').decode(bytes)) as unknown;
      return parsed !== null && typeof parsed === 'object';
    } catch {
      return false;
    }
  }
  return false;
}

export function isAlphaReleaseWebActive(): boolean {
  return Boolean(
    typeof window !== 'undefined' &&
      (window as Window & { __METROPOLITANO_ALPHA_BOOTED__?: boolean }).__METROPOLITANO_ALPHA_BOOTED__
  );
}

export function loadAlphaReleaseState(): AlphaReleaseState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STATE };
    const parsed = JSON.parse(raw) as Partial<AlphaReleaseState>;
    return {
      ...DEFAULT_STATE,
      ...parsed,
      installedFiles: Array.isArray(parsed.installedFiles)
        ? parsed.installedFiles.filter((f): f is string => typeof f === 'string' && isSafeAlphaLogicalPath(f))
        : [],
      fileHashes:
        parsed.fileHashes && typeof parsed.fileHashes === 'object' ? { ...parsed.fileHashes } : {},
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

export function saveAlphaReleaseState(next: AlphaReleaseState): AlphaReleaseState {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Cuota llena o modo privado
  }
  return next;
}

async function persistAlphaReleaseMeta(state: AlphaReleaseState): Promise<void> {
  await savePersistentText(NATIVE_META_PATH, JSON.stringify(state));
}

export async function hydrateAlphaReleaseFromDisk(): Promise<AlphaReleaseState> {
  const current = loadAlphaReleaseState();
  try {
    const raw = await loadPersistentText(NATIVE_META_PATH);
    if (!raw) return current;
    const parsed = JSON.parse(raw) as Partial<AlphaReleaseState>;
    const merged: AlphaReleaseState = {
      ...DEFAULT_STATE,
      ...current,
      ...parsed,
      installedFiles: Array.isArray(parsed.installedFiles)
        ? parsed.installedFiles.filter((f): f is string => typeof f === 'string' && isSafeAlphaLogicalPath(f))
        : current.installedFiles,
    };
    return saveAlphaReleaseState(merged);
  } catch {
    return current;
  }
}

export async function inspectAlphaReleaseRemote(): Promise<AlphaReleaseRemoteInfo> {
  const res = await fetch(ALPHA_RELEASE_API_URL, {
    headers: { Accept: 'application/vnd.github.v3+json' },
    cache: 'no-store',
  });
  if (res.status === 404) {
    throw new Error('Aún no existe el Pre-release alpha-latest en GitHub. Ejecuta el workflow manual primero.');
  }
  if (!res.ok) {
    throw new Error(`No se pudo consultar alpha-latest en GitHub API (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as {
    tag_name?: string;
    name?: string;
    published_at?: string;
    assets?: Array<{ size?: number }>;
  };
  const assets = Array.isArray(data.assets) ? data.assets : [];
  const totalBytes = assets.reduce((acc, a) => acc + (typeof a.size === 'number' ? a.size : 0), 0);
  return {
    tag: data.tag_name ?? ALPHA_RELEASE_TAG,
    title: data.name ?? 'Alpha Latest',
    publishedAt: data.published_at ?? null,
    assetCount: assets.length,
    totalBytes,
  };
}

export async function syncAlphaReleaseFromGithub(
  categories: AlphaReleaseCategory[],
  onProgress?: (progress: AlphaReleaseProgress) => void,
  options?: { manifestTimeoutMs?: number }
): Promise<{
  state: AlphaReleaseState;
  manifest: AlphaReleaseManifest;
  downloadedCount: number;
  skippedCount: number;
  changedPaths: string[];
}> {
  const current = loadAlphaReleaseState();
  if (!current.acceptedTerms) {
    throw new Error('Debes aceptar los términos de Alpha Release antes de descargar binarios.');
  }
  if (categories.length === 0) {
    throw new Error('Selecciona al menos una categoría (WASM, React/JS, scripts, .glb o .ogg) para descargar.');
  }

  const cacheBust = `?t=${Date.now()}`;
  const manifestBytes = await fetchUrlBytes(
    `${ALPHA_RELEASE_DOWNLOAD_BASE}/alpha-manifest.json${cacheBust}`,
    options?.manifestTimeoutMs ?? 45000
  );
  const manifestText = new TextDecoder('utf-8').decode(manifestBytes);
  const manifest = parseAlphaReleaseManifest(manifestText);
  if (!manifest) {
    throw new Error('El manifiesto alpha-manifest.json descargado está dañado o vacío.');
  }

  const targetFiles = manifest.files.filter((file) => {
    const cat = getAlphaCategoryFromPath(file.logicalPath);
    return cat !== null && categories.includes(cat);
  });

  if (targetFiles.length === 0) {
    throw new Error('El Release alpha-latest no contiene archivos para las categorías elegidas.');
  }

  const installedSet = new Set<string>(current.installedFiles);
  const nextHashes: Record<string, string> = { ...current.fileHashes };
  const changedPaths: string[] = [];
  let downloadedCount = 0;
  let skippedCount = 0;

  for (let i = 0; i < targetFiles.length; i++) {
    const file = targetFiles[i];
    const knownHash = current.fileHashes[file.logicalPath];
    if (file.sha256 && knownHash === file.sha256 && installedSet.has(file.logicalPath)) {
      const existing = await loadPersistentBytes(`${NATIVE_DIR_PREFIX}/${file.logicalPath}`);
      if (existing && existing.byteLength > 0) {
        skippedCount += 1;
        onProgress?.({
          completed: i + 1,
          total: targetFiles.length,
          currentFile: `${file.assetName} (al día)`,
        });
        continue;
      }
    }

    onProgress?.({
      completed: i,
      total: targetFiles.length,
      currentFile: file.assetName,
    });

    const assetBytes = await fetchUrlBytes(
      `${ALPHA_RELEASE_DOWNLOAD_BASE}/${encodeURIComponent(file.assetName)}${cacheBust}`
    );
    if (!validateBinaryMagicHeader(file.logicalPath, assetBytes)) {
      throw new Error(`Formato o cabecera inválida en ${file.assetName}; se abortó la instalación.`);
    }

    await savePersistentBytes(`${NATIVE_DIR_PREFIX}/${file.logicalPath}`, assetBytes);
    installedSet.add(file.logicalPath);
    if (file.sha256) {
      nextHashes[file.logicalPath] = file.sha256;
    }
    changedPaths.push(file.logicalPath);
    downloadedCount += 1;
  }

  onProgress?.({
    completed: targetFiles.length,
    total: targetFiles.length,
    currentFile: 'Completado',
  });

  const installedFiles = Array.from(installedSet).sort();
  let installedBytes = 0;
  for (const path of installedFiles) {
    const stored = await loadPersistentBytes(`${NATIVE_DIR_PREFIX}/${path}`);
    if (stored) installedBytes += stored.byteLength;
  }

  const nextState = saveAlphaReleaseState({
    acceptedTerms: true,
    enabled: true,
    lastSyncIso: new Date().toISOString(),
    lastCommitSha: manifest.commitSha,
    releaseTitle: `alpha-latest${manifest.commitSha ? ` (${manifest.commitSha})` : ''}`,
    lastError: null,
    installedFiles,
    installedBytes,
    fileHashes: nextHashes,
  });

  await persistAlphaReleaseMeta(nextState);

  return {
    state: nextState,
    manifest,
    downloadedCount,
    skippedCount,
    changedPaths,
  };
}

/**
 * Sincronización automática ejecutada ANTES de arrancar React/Three/WASM cuando
 * el usuario tiene el canal Alpha activo. Solo descarga archivos con SHA-256 nuevo
 * y nunca bloquea el arranque si no hay red o CORS impide descargar.
 */
export async function syncAlphaReleaseBeforeBoot(
  onProgress?: (progress: AlphaReleaseProgress) => void
): Promise<AlphaPreBootSyncReport> {
  const current = loadAlphaReleaseState();
  if (!current.acceptedTerms || !current.enabled) {
    return {
      checked: false,
      downloadedCount: 0,
      skippedCount: 0,
      wasmChanged: false,
      webChanged: false,
      scriptsChanged: false,
      commitSha: current.lastCommitSha,
      warning: null,
    };
  }

  try {
    const result = await syncAlphaReleaseFromGithub(
      ['wasm', 'web', 'scripts', 'models', 'audio'],
      onProgress,
      { manifestTimeoutMs: 7500 }
    );
    const wasmChanged = result.changedPaths.some((p) => p.startsWith('wasm/'));
    const webChanged = result.changedPaths.some((p) => p.startsWith('web/'));
    const scriptsChanged = result.changedPaths.some((p) => p.startsWith('scripts/') || p.startsWith('config/'));
    return {
      checked: true,
      downloadedCount: result.downloadedCount,
      skippedCount: result.skippedCount,
      wasmChanged,
      webChanged,
      scriptsChanged,
      commitSha: result.manifest.commitSha,
      warning: null,
    };
  } catch (err) {
    return {
      checked: true,
      downloadedCount: 0,
      skippedCount: 0,
      wasmChanged: false,
      webChanged: false,
      scriptsChanged: false,
      commitSha: current.lastCommitSha,
      warning: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function clearAlphaReleaseOverrides(): Promise<AlphaReleaseState> {
  const prev = loadAlphaReleaseState();
  await clearPersistentSubdir(NATIVE_DIR_PREFIX);
  const next = saveAlphaReleaseState({
    ...prev,
    enabled: false,
    lastError: null,
    installedFiles: [],
    installedBytes: 0,
    fileHashes: {},
  });
  await persistAlphaReleaseMeta(next);
  return next;
}

export async function markAlphaReleaseFallbackError(reason: string): Promise<AlphaReleaseState> {
  const prev = loadAlphaReleaseState();
  const next = saveAlphaReleaseState({
    ...prev,
    enabled: false,
    lastError: reason,
  });
  await persistAlphaReleaseMeta(next);
  return next;
}

export async function loadActiveAlphaReleaseBinary(
  logicalPath: string
): Promise<Uint8Array | null> {
  if (!isSafeAlphaLogicalPath(logicalPath)) return null;
  const state = loadAlphaReleaseState();
  if (!state.acceptedTerms || !state.enabled) return null;
  if (!state.installedFiles.includes(logicalPath)) return null;

  const bytes = await loadPersistentBytes(`${NATIVE_DIR_PREFIX}/${logicalPath}`);
  if (!bytes || !validateBinaryMagicHeader(logicalPath, bytes)) {
    return null;
  }
  return bytes;
}

export async function loadActiveAlphaReleaseText(
  logicalPath: string
): Promise<string | null> {
  const bytes = await loadActiveAlphaReleaseBinary(logicalPath);
  if (!bytes) return null;
  try {
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return null;
  }
}
