/**
 * Gestor de actualizaciones experimentales (Canal Alpha Tester vía GitHub Raw).
 * Permite a los usuarios que acepten los riesgos descargar scripts Lua 5.5 y datos tácticos
 * directamente desde la rama `main` de https://github.com/LuisAlejandro544/Poly
 * sin recompilar el APK base.
 */

export const GITHUB_REPO_URL = 'https://github.com/LuisAlejandro544/Poly';
export const GITHUB_RAW_BASE = 'https://raw.githubusercontent.com/LuisAlejandro544/Poly/main';
export const GITHUB_API_COMMIT_URL =
  'https://api.github.com/repos/LuisAlejandro544/Poly/commits/main';

const STORAGE_KEY = 'metropolitano_alpha_raw_v1';

export interface AlphaRawState {
  acceptedTerms: boolean;
  enabled: boolean;
  lastSyncIso: string | null;
  lastCommitSha: string | null;
  lastCommitMessage: string | null;
  remoteVersion: string | null;
  lastError: string | null;
  cachedWeaponsLua: string | null;
  cachedRulesLua: string | null;
  cachedCollidersJson: string | null;
}

export interface AlphaRawSyncResult {
  state: AlphaRawState;
  weaponsLua: string;
  rulesLua: string;
  collidersJson: string | null;
  commitSha: string | null;
  commitMessage: string | null;
}

const DEFAULT_STATE: AlphaRawState = {
  acceptedTerms: false,
  enabled: false,
  lastSyncIso: null,
  lastCommitSha: null,
  lastCommitMessage: null,
  remoteVersion: null,
  lastError: null,
  cachedWeaponsLua: null,
  cachedRulesLua: null,
  cachedCollidersJson: null,
};

export function loadAlphaRawState(): AlphaRawState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STATE };
    const parsed = JSON.parse(raw) as Partial<AlphaRawState>;
    return { ...DEFAULT_STATE, ...parsed };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

export function saveAlphaRawState(next: AlphaRawState): AlphaRawState {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Almacenamiento restringido en modo privado o cuota llena
  }
  return next;
}

export function clearAlphaRawOverrides(): AlphaRawState {
  const prev = loadAlphaRawState();
  return saveAlphaRawState({
    ...prev,
    enabled: false,
    lastError: null,
    cachedWeaponsLua: null,
    cachedRulesLua: null,
    cachedCollidersJson: null,
  });
}

export function getActiveAlphaRawOverrides(): {
  weaponsLua: string | null;
  rulesLua: string | null;
  collidersJson: string | null;
} | null {
  const state = loadAlphaRawState();
  if (!state.acceptedTerms || !state.enabled) {
    return null;
  }
  if (!state.cachedWeaponsLua && !state.cachedRulesLua && !state.cachedCollidersJson) {
    return null;
  }
  return {
    weaponsLua: state.cachedWeaponsLua,
    rulesLua: state.cachedRulesLua,
    collidersJson: state.cachedCollidersJson,
  };
}

/**
 * Descarga en vivo los archivos más recientes desde GitHub Raw (rama `main`).
 * Valida la respuesta HTTP y el JSON antes de persistir el caché Alpha.
 */
export async function syncAlphaRawFromGithub(): Promise<AlphaRawSyncResult> {
  const current = loadAlphaRawState();
  if (!current.acceptedTerms) {
    throw new Error('Debes aceptar los términos de Alpha Tester antes de descargar desde GitHub Raw.');
  }

  const cacheBust = `?t=${Date.now()}`;
  const [weaponsRes, rulesRes, collidersRes, pkgRes, commitRes] = await Promise.all([
    fetch(`${GITHUB_RAW_BASE}/public/scripts/weapons.lua${cacheBust}`, { cache: 'no-store' }),
    fetch(`${GITHUB_RAW_BASE}/public/scripts/match_rules.lua${cacheBust}`, { cache: 'no-store' }),
    fetch(`${GITHUB_RAW_BASE}/src/game/metropolitanoColliders.json${cacheBust}`, {
      cache: 'no-store',
    }).catch(() => null),
    fetch(`${GITHUB_RAW_BASE}/package.json${cacheBust}`, { cache: 'no-store' }).catch(() => null),
    fetch(GITHUB_API_COMMIT_URL, {
      headers: { Accept: 'application/vnd.github.v3+json' },
      cache: 'no-store',
    }).catch(() => null),
  ]);

  if (!weaponsRes.ok || !rulesRes.ok) {
    const errMsg = `Error al descargar scripts desde GitHub Raw (HTTP ${weaponsRes.status}/${rulesRes.status}).`;
    saveAlphaRawState({ ...current, lastError: errMsg });
    throw new Error(errMsg);
  }

  const [weaponsLua, rulesLua] = await Promise.all([weaponsRes.text(), rulesRes.text()]);

  let collidersJson: string | null = null;
  if (collidersRes && collidersRes.ok) {
    const text = await collidersRes.text();
    try {
      const parsed = JSON.parse(text) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        collidersJson = text;
      }
    } catch {
      // Ignorar JSON experimental malformado para no romper las colisiones base
    }
  }

  let remoteVersion = current.remoteVersion;
  if (pkgRes && pkgRes.ok) {
    try {
      const pkg = (await pkgRes.json()) as { version?: string };
      if (pkg.version) remoteVersion = pkg.version;
    } catch {
      // Opcional
    }
  }

  let commitSha: string | null = current.lastCommitSha;
  let commitMessage: string | null = current.lastCommitMessage;
  if (commitRes && commitRes.ok) {
    try {
      const data = (await commitRes.json()) as {
        sha?: string;
        commit?: { message?: string };
      };
      if (data.sha) commitSha = data.sha.slice(0, 7);
      if (data.commit?.message) {
        commitMessage = data.commit.message.split('\n')[0].slice(0, 90);
      }
    } catch {
      // GitHub API puede estar limitada por IP; Raw sigue funcionando sin problema
    }
  }

  const nextState = saveAlphaRawState({
    acceptedTerms: true,
    enabled: true,
    lastSyncIso: new Date().toISOString(),
    lastCommitSha: commitSha,
    lastCommitMessage: commitMessage,
    remoteVersion,
    lastError: null,
    cachedWeaponsLua: weaponsLua,
    cachedRulesLua: rulesLua,
    cachedCollidersJson: collidersJson,
  });

  return {
    state: nextState,
    weaponsLua,
    rulesLua,
    collidersJson,
    commitSha,
    commitMessage,
  };
}
