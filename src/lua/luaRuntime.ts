/**
 * Runtime Lua 5.5 sobre WebAssembly (wasmoon 2.0).
 * Carga los archivos /scripts/weapons.lua y /scripts/match_rules.lua,
 * evalúa sus tablas globales y funciones en Lua 5.5 y expone una API tipada
 * hacia TypeScript/Three.js y el motor táctico.
 */

import Lua, { type LuaEngine } from 'wasmoon';
import luaWasmUrl from 'wasmoon/dist/glue.wasm?url';
import { getActiveAlphaRawOverrides } from '../game/alphaRawUpdater';

export type WeaponId = 'ak47' | 'glock18';

export interface WeaponSpec {
  id: WeaponId;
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
  shellVelocity: { x: number; y: number; z: number };
  soundProfile: 'rifle_762' | 'pistol_9mm';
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
}

export type LuaSourceMode = 'bundled' | 'alpha-raw' | 'alpha-fallback';

export interface LuaRuntimeState {
  luaVersion: string;
  sourceMode: LuaSourceMode;
  alphaWarning: string | null;
  weapons: Record<WeaponId, WeaponSpec>;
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
    shellVelocity: { x: 2.6, y: 2.2, z: 0.35 },
    soundProfile: 'rifle_762',
    dps: 340,
  },
  glock18: {
    id: 'glock18',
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
    shellVelocity: { x: 2.1, y: 1.9, z: 0.2 },
    soundProfile: 'pistol_9mm',
    dps: 332,
  },
};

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
  const alphaOverrides = getActiveAlphaRawOverrides();

  const evaluateScripts = async (wCode: string, rCode: string) => {
    const candidateLua = luaModule.createState();
    try {
      luaVersion = String(candidateLua.global.get('_VERSION') ?? 'Lua 5.5');
      await candidateLua.doString(wCode);
      await candidateLua.doString(rCode);

      const rawWeapons = candidateLua.global.get('WEAPONS') as Record<string, Omit<WeaponSpec, 'dps'>>;
      const getDps = candidateLua.global.get('get_weapon_dps') as (id: string) => number;
      const rawRules = candidateLua.global.get('MATCH_RULES') as MatchRulesSpec;

      const ak = rawWeapons?.ak47 ?? DEFAULT_WEAPONS_FALLBACK.ak47;
      const g18 = rawWeapons?.glock18 ?? DEFAULT_WEAPONS_FALLBACK.glock18;

      const previous = activeLua;
      activeLua = candidateLua;
      previous?.global.close();

      return {
        weapons: {
          ak47: { ...ak, dps: Number(getDps ? getDps('ak47') : 340) },
          glock18: { ...g18, dps: Number(getDps ? getDps('glock18') : 332) },
        } as Record<WeaponId, WeaponSpec>,
        matchRules: { ...rawRules },
      };
    } catch (err) {
      candidateLua.global.close();
      throw err;
    }
  };

  let activeWeaponsSource = alphaOverrides?.weaponsLua ?? bundled.weaponsSource;
  let activeRulesSource = alphaOverrides?.rulesLua ?? bundled.rulesSource;
  let sourceMode: LuaSourceMode = alphaOverrides ? 'alpha-raw' : 'bundled';
  let alphaWarning: string | null = null;

  let parsed: { weapons: Record<WeaponId, WeaponSpec>; matchRules: MatchRulesSpec };
  try {
    parsed = await evaluateScripts(activeWeaponsSource, activeRulesSource);
  } catch (err) {
    if (alphaOverrides) {
      alphaWarning = `El script Alpha Raw falló (${err instanceof Error ? err.message : String(err)}); se restauró la copia local.`;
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
      state.matchRules = parsed.matchRules;
      state.weaponsSource = wCode;
      state.rulesSource = rCode;
      state.alphaWarning = null;
    },
    reloadBundledLua: async () => {
      const freshBundled = await fetchBundledLuaSources();
      parsed = await evaluateScripts(freshBundled.weaponsSource, freshBundled.rulesSource);
      state.weapons = parsed.weapons;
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
