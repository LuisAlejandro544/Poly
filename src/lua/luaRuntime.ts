/**
 * Runtime Lua 5.5 sobre WebAssembly (wasmoon 2.0).
 * Carga los archivos /scripts/weapons.lua y /scripts/match_rules.lua,
 * evalúa dinámicamente todas las armas de WEAPONS y reglas de MATCH_RULES en Lua 5.5
 * y expone una API tipada y extensible hacia TypeScript/Three.js.
 */

import Lua, { type LuaEngine } from 'wasmoon';
import luaWasmUrl from 'wasmoon/dist/glue.wasm?url';
import { getActiveAlphaRawOverrides } from '../game/alphaRawUpdater';
import { loadActiveAlphaReleaseText } from '../game/alphaReleaseUpdater';

export type WeaponId = string;

export interface WeaponVec3 {
  x: number;
  y: number;
  z: number;
}

export interface WeaponSpec {
  id: WeaponId;
  slot: number;
  name: string;
  category: string;
  modelUrl: string;
  damage: number;
  headshotMultiplier: number;
  rpm: number;
  magSize: number;
  reserveMax: number;
  reloadDuration: number;
  automatic: boolean;
  baseSpread: number;
  adsSpread: number;
  moveSpread: number;
  recoilPitch: number;
  recoilYaw: number;
  adsFov: number;
  drawTime: number;
  holsterTime: number;
  armoryScale: number;
  hipPos: WeaponVec3;
  adsPos: WeaponVec3;
  shellVelocity: WeaponVec3;
  soundProfile: string;
  dps: number;
}

export interface MatchRulesSpec {
  mapName: string;
  mapSubtitle: string;
  mapModelUrl: string;
  botModelUrl: string;
  casingModelUrl: string;
  alliesCount: number;
  hostilesCount: number;
  targetScore: number;
  respawnDelay: number;
  botAccuracy: number;
  conquestMapModelUrl?: string;
  conquestTeamSize?: number;
  conquestPrepSeconds?: number;
  conquestMaxScore?: number;
  conquestPointsPerKill?: number;
  conquestFlagPointIntervalSec?: number;
}

export type LuaSourceMode = 'bundled' | 'alpha-raw' | 'alpha-release' | 'alpha-fallback';

export interface LuaRuntimeState {
  luaVersion: string;
  sourceMode: LuaSourceMode;
  alphaWarning: string | null;
  weapons: Record<WeaponId, WeaponSpec>;
  weaponOrder: WeaponId[];
  matchRules: MatchRulesSpec;
  weaponsSource: string;
  rulesSource: string;
  computeMatchRating: (kills: number, deaths: number, headshots: number) => number;
  applyLiveLuaPatch: (weaponsCode: string, rulesCode: string) => Promise<void>;
  reloadBundledLua: () => Promise<{ weaponsSource: string; rulesSource: string }>;
  dispose: () => void;
}

const DEFAULT_WEAPONS_FALLBACK: Record<WeaponId, WeaponSpec> = {
  ak47: {
    id: 'ak47',
    slot: 1,
    name: 'AK-47',
    category: 'Fusil de Asalto · 7.62x39mm',
    modelUrl: '/models/rifle_762.glb',
    damage: 34,
    headshotMultiplier: 2.4,
    rpm: 600,
    magSize: 30,
    reserveMax: 150,
    reloadDuration: 2.13,
    automatic: true,
    baseSpread: 0.012,
    adsSpread: 0.003,
    moveSpread: 0.028,
    recoilPitch: 0.032,
    recoilYaw: 0.014,
    adsFov: 54,
    drawTime: 0.45,
    holsterTime: 0.25,
    armoryScale: 1.65,
    hipPos: { x: 0.23, y: -0.22, z: -0.44 },
    adsPos: { x: 0.0, y: -0.155, z: -0.35 },
    shellVelocity: { x: 2.6, y: 2.2, z: 0.35 },
    soundProfile: 'rifle_762',
    dps: 340,
  },
  mp40: {
    id: 'mp40',
    slot: 2,
    name: 'MP40',
    category: 'Subfusil Táctico · 9x19mm',
    modelUrl: '/models/smg_mp40.glb',
    damage: 25,
    headshotMultiplier: 2.1,
    rpm: 540,
    magSize: 32,
    reserveMax: 160,
    reloadDuration: 1.9,
    automatic: true,
    baseSpread: 0.014,
    adsSpread: 0.004,
    moveSpread: 0.02,
    recoilPitch: 0.02,
    recoilYaw: 0.011,
    adsFov: 58,
    drawTime: 0.38,
    holsterTime: 0.22,
    armoryScale: 1.72,
    hipPos: { x: 0.22, y: -0.21, z: -0.42 },
    adsPos: { x: 0.0, y: -0.148, z: -0.33 },
    shellVelocity: { x: 2.3, y: 2.0, z: 0.28 },
    soundProfile: 'smg_9mm',
    dps: 225,
  },
  awm: {
    id: 'awm',
    slot: 3,
    name: 'AWM .338',
    category: 'Rifle Francotirador · .338 Lapua',
    modelUrl: '/models/sniper_338.glb',
    damage: 92,
    headshotMultiplier: 2.5,
    rpm: 56,
    magSize: 5,
    reserveMax: 25,
    reloadDuration: 2.6,
    automatic: false,
    baseSpread: 0.024,
    adsSpread: 0.0005,
    moveSpread: 0.044,
    recoilPitch: 0.068,
    recoilYaw: 0.016,
    adsFov: 28,
    drawTime: 0.55,
    holsterTime: 0.3,
    armoryScale: 1.38,
    hipPos: { x: 0.24, y: -0.23, z: -0.47 },
    adsPos: { x: 0.0, y: -0.165, z: -0.3 },
    shellVelocity: { x: 2.4, y: 2.3, z: 0.42 },
    soundProfile: 'sniper_338',
    dps: 85,
  },
  glock18: {
    id: 'glock18',
    slot: 4,
    name: 'Glock 18',
    category: 'Pistola Automática · 9x19mm',
    modelUrl: '/models/pistol_9mm.glb',
    damage: 21,
    headshotMultiplier: 2.1,
    rpm: 950,
    magSize: 20,
    reserveMax: 120,
    reloadDuration: 1.6,
    automatic: true,
    baseSpread: 0.016,
    adsSpread: 0.005,
    moveSpread: 0.024,
    recoilPitch: 0.022,
    recoilYaw: 0.011,
    adsFov: 62,
    drawTime: 0.32,
    holsterTime: 0.18,
    armoryScale: 2.65,
    hipPos: { x: 0.21, y: -0.2, z: -0.4 },
    adsPos: { x: 0.0, y: -0.14, z: -0.31 },
    shellVelocity: { x: 2.1, y: 1.9, z: 0.2 },
    soundProfile: 'pistol_9mm',
    dps: 332,
  },
  mg42: {
    id: 'mg42',
    slot: 5,
    name: 'MG42',
    category: 'Ametralladora Ligera · 7.92x57mm',
    modelUrl: '/models/lmg_mg42.glb',
    damage: 28,
    headshotMultiplier: 2.1,
    rpm: 950,
    magSize: 100,
    reserveMax: 300,
    reloadDuration: 3.2,
    automatic: true,
    baseSpread: 0.017,
    adsSpread: 0.0045,
    moveSpread: 0.036,
    recoilPitch: 0.025,
    recoilYaw: 0.018,
    adsFov: 52,
    drawTime: 0.52,
    holsterTime: 0.28,
    armoryScale: 1.32,
    hipPos: { x: 0.24, y: -0.23, z: -0.46 },
    adsPos: { x: 0.0, y: -0.162, z: -0.36 },
    shellVelocity: { x: 2.8, y: 2.4, z: 0.35 },
    soundProfile: 'lmg_792',
    dps: 443,
  },
};

function sanitizeVec3(raw: Partial<WeaponVec3> | undefined, fallback: WeaponVec3): WeaponVec3 {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  return {
    x: typeof raw.x === 'number' && Number.isFinite(raw.x) ? raw.x : fallback.x,
    y: typeof raw.y === 'number' && Number.isFinite(raw.y) ? raw.y : fallback.y,
    z: typeof raw.z === 'number' && Number.isFinite(raw.z) ? raw.z : fallback.z,
  };
}

function normalizeWeaponSpec(
  key: string,
  raw: Partial<WeaponSpec> | undefined,
  index: number,
  getDps?: (id: string) => number
): WeaponSpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : key;
  const fb = DEFAULT_WEAPONS_FALLBACK[id] ?? DEFAULT_WEAPONS_FALLBACK.ak47;
  const damage = typeof raw.damage === 'number' && Number.isFinite(raw.damage) ? raw.damage : fb.damage;
  const rpm = typeof raw.rpm === 'number' && Number.isFinite(raw.rpm) ? raw.rpm : fb.rpm;
  const dpsFromLua = getDps ? Number(getDps(id)) : NaN;
  const dps = Number.isFinite(dpsFromLua) && dpsFromLua > 0 ? dpsFromLua : Math.floor(damage * (rpm / 60));

  return {
    id,
    slot: typeof raw.slot === 'number' && Number.isFinite(raw.slot) ? raw.slot : index + 1,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : id.toUpperCase(),
    category: typeof raw.category === 'string' && raw.category.trim() ? raw.category : fb.category,
    modelUrl: typeof raw.modelUrl === 'string' && raw.modelUrl.trim() ? raw.modelUrl : fb.modelUrl,
    damage,
    headshotMultiplier:
      typeof raw.headshotMultiplier === 'number' && Number.isFinite(raw.headshotMultiplier)
        ? raw.headshotMultiplier
        : fb.headshotMultiplier,
    rpm,
    magSize:
      typeof raw.magSize === 'number' && Number.isFinite(raw.magSize)
        ? Math.max(1, Math.round(raw.magSize))
        : fb.magSize,
    reserveMax:
      typeof raw.reserveMax === 'number' && Number.isFinite(raw.reserveMax)
        ? Math.max(0, Math.round(raw.reserveMax))
        : fb.reserveMax,
    reloadDuration:
      typeof raw.reloadDuration === 'number' && Number.isFinite(raw.reloadDuration)
        ? Math.max(0.4, raw.reloadDuration)
        : fb.reloadDuration,
    automatic: typeof raw.automatic === 'boolean' ? raw.automatic : fb.automatic,
    baseSpread:
      typeof raw.baseSpread === 'number' && Number.isFinite(raw.baseSpread)
        ? raw.baseSpread
        : fb.baseSpread,
    adsSpread:
      typeof raw.adsSpread === 'number' && Number.isFinite(raw.adsSpread)
        ? raw.adsSpread
        : fb.adsSpread,
    moveSpread:
      typeof raw.moveSpread === 'number' && Number.isFinite(raw.moveSpread)
        ? raw.moveSpread
        : fb.moveSpread,
    recoilPitch:
      typeof raw.recoilPitch === 'number' && Number.isFinite(raw.recoilPitch)
        ? raw.recoilPitch
        : fb.recoilPitch,
    recoilYaw:
      typeof raw.recoilYaw === 'number' && Number.isFinite(raw.recoilYaw)
        ? raw.recoilYaw
        : fb.recoilYaw,
    adsFov:
      typeof raw.adsFov === 'number' && Number.isFinite(raw.adsFov) ? raw.adsFov : fb.adsFov,
    drawTime:
      typeof raw.drawTime === 'number' && Number.isFinite(raw.drawTime)
        ? Math.max(0.12, raw.drawTime)
        : fb.drawTime,
    holsterTime:
      typeof raw.holsterTime === 'number' && Number.isFinite(raw.holsterTime)
        ? Math.max(0.1, raw.holsterTime)
        : fb.holsterTime,
    armoryScale:
      typeof raw.armoryScale === 'number' && Number.isFinite(raw.armoryScale)
        ? raw.armoryScale
        : fb.armoryScale,
    hipPos: sanitizeVec3(raw.hipPos, fb.hipPos),
    adsPos: sanitizeVec3(raw.adsPos, fb.adsPos),
    shellVelocity: sanitizeVec3(raw.shellVelocity, fb.shellVelocity),
    soundProfile:
      typeof raw.soundProfile === 'string' && raw.soundProfile.trim()
        ? raw.soundProfile
        : fb.soundProfile,
    dps,
  };
}

export function sortWeaponOrder(weapons: Record<WeaponId, WeaponSpec>): WeaponId[] {
  return Object.values(weapons)
    .sort((a, b) => a.slot - b.slot || a.name.localeCompare(b.name))
    .map((w) => w.id);
}

async function fetchBundledLuaSources(): Promise<{ weaponsSource: string; rulesSource: string }> {
  const [weaponsRes, rulesRes] = await Promise.all([
    fetch('/scripts/weapons.lua'),
    fetch('/scripts/match_rules.lua'),
  ]);
  if (!weaponsRes.ok || !rulesRes.ok) {
    throw new Error('No se pudieron cargar los scripts Lua desde /scripts/.');
  }
  const [weaponsSource, rulesSource] = await Promise.all([weaponsRes.text(), rulesRes.text()]);
  return { weaponsSource, rulesSource };
}

export async function initLuaRuntime(): Promise<LuaRuntimeState> {
  const luaModule = await Lua.load({ wasmFile: luaWasmUrl });
  let activeLua: LuaEngine | null = null;
  let luaVersion = 'Lua 5.5';

  const bundled = await fetchBundledLuaSources();
  const alphaRawOverrides = getActiveAlphaRawOverrides();
  const [alphaRelWeapons, alphaRelRules] = await Promise.all([
    loadActiveAlphaReleaseText('scripts/weapons.lua'),
    loadActiveAlphaReleaseText('scripts/match_rules.lua'),
  ]);

  const evaluateScripts = async (wCode: string, rCode: string) => {
    const candidateLua = luaModule.createState();
    try {
      luaVersion = String(candidateLua.global.get('_VERSION') ?? 'Lua 5.5');
      await candidateLua.doString(wCode);
      await candidateLua.doString(rCode);

      const rawWeapons = candidateLua.global.get('WEAPONS') as Record<string, Partial<WeaponSpec>> | null;
      const getDps = candidateLua.global.get('get_weapon_dps') as ((id: string) => number) | undefined;
      const rawRules = candidateLua.global.get('MATCH_RULES') as MatchRulesSpec;

      const parsedWeapons: Record<WeaponId, WeaponSpec> = {};
      if (rawWeapons && typeof rawWeapons === 'object') {
        const entries = Object.entries(rawWeapons);
        entries.forEach(([key, val], idx) => {
          const normalized = normalizeWeaponSpec(key, val, idx, getDps);
          if (normalized) {
            parsedWeapons[normalized.id] = normalized;
          }
        });
      }

      if (Object.keys(parsedWeapons).length === 0) {
        Object.assign(parsedWeapons, DEFAULT_WEAPONS_FALLBACK);
      }

      const previous = activeLua;
      activeLua = candidateLua;
      previous?.global.close();

      return {
        weapons: parsedWeapons,
        weaponOrder: sortWeaponOrder(parsedWeapons),
        matchRules: { ...rawRules },
      };
    } catch (err) {
      candidateLua.global.close();
      throw err;
    }
  };

  let activeWeaponsSource = alphaRawOverrides?.weaponsLua ?? alphaRelWeapons ?? bundled.weaponsSource;
  let activeRulesSource = alphaRawOverrides?.rulesLua ?? alphaRelRules ?? bundled.rulesSource;
  let sourceMode: LuaSourceMode = alphaRawOverrides
    ? 'alpha-raw'
    : alphaRelWeapons || alphaRelRules
      ? 'alpha-release'
      : 'bundled';
  let alphaWarning: string | null = null;

  let parsed: {
    weapons: Record<WeaponId, WeaponSpec>;
    weaponOrder: WeaponId[];
    matchRules: MatchRulesSpec;
  };
  try {
    parsed = await evaluateScripts(activeWeaponsSource, activeRulesSource);
  } catch (err) {
    if (sourceMode !== 'bundled') {
      alphaWarning = `El script Alpha falló (${err instanceof Error ? err.message : String(err)}); se restauró la copia local.`;
      sourceMode = 'alpha-fallback';
      activeWeaponsSource = bundled.weaponsSource;
      activeRulesSource = bundled.rulesSource;
      parsed = await evaluateScripts(activeWeaponsSource, activeRulesSource);
    } else {
      throw err;
    }
  }

  const state: LuaRuntimeState = {
    luaVersion,
    sourceMode,
    alphaWarning,
    weapons: parsed.weapons,
    weaponOrder: parsed.weaponOrder,
    matchRules: parsed.matchRules,
    weaponsSource: activeWeaponsSource,
    rulesSource: activeRulesSource,
    computeMatchRating: (kills: number, deaths: number, headshots: number) => {
      const fn = activeLua?.global.get('compute_match_rating') as
        | ((k: number, d: number, h: number) => number)
        | undefined;
      return fn ? Number(fn(kills, deaths, headshots)) : kills * 100;
    },
    applyLiveLuaPatch: async (wCode: string, rCode: string) => {
      parsed = await evaluateScripts(wCode, rCode);
      state.weapons = parsed.weapons;
      state.weaponOrder = parsed.weaponOrder;
      state.matchRules = parsed.matchRules;
      state.weaponsSource = wCode;
      state.rulesSource = rCode;
      state.alphaWarning = null;
    },
    reloadBundledLua: async () => {
      const freshBundled = await fetchBundledLuaSources();
      parsed = await evaluateScripts(freshBundled.weaponsSource, freshBundled.rulesSource);
      state.weapons = parsed.weapons;
      state.weaponOrder = parsed.weaponOrder;
      state.matchRules = parsed.matchRules;
      state.weaponsSource = freshBundled.weaponsSource;
      state.rulesSource = freshBundled.rulesSource;
      state.sourceMode = 'bundled';
      state.alphaWarning = null;
      return freshBundled;
    },
    dispose: () => {
      activeLua?.global.close();
      activeLua = null;
    },
  };

  return state;
}
