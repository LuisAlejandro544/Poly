/**
 * Contenedor modular de Ajustes del Motor.
 * Orquesta las pestañas especializadas:
 * - `EngineSettingsTab`: sensibilidad, FOV, bots, gráficos y FPS.
 * - `LuaEditorTab`: editor en vivo Lua 5.5 (`weapons.lua` / `match_rules.lua`).
 * - `AlphaRawTab`: canal Alpha Tester Raw desde GitHub `main`.
 * - `AlphaReleasePanel`: canal incremental `alpha-latest`.
 */

import React, { useState } from 'react';
import { ArrowLeft, Code2, FlaskConical, Package, Sliders } from 'lucide-react';
import { AlphaReleasePanel } from './AlphaReleasePanel';
import { EngineSettingsTab } from './settings/EngineSettingsTab';
import { LuaEditorTab } from './settings/LuaEditorTab';
import { AlphaRawTab } from './settings/AlphaRawTab';
import type { GameSettings } from '../game/types';
import { soundEngine } from '../audio/soundEngine';
import type { LuaSourceMode } from '../lua/luaRuntime';

interface SettingsScreenProps {
  settings: GameSettings;
  weaponsLua: string;
  rulesLua: string;
  luaSourceMode: LuaSourceMode;
  alphaWarning: string | null;
  alphaReleaseWarning: string | null;
  usingAlphaReleaseWasm: boolean;
  onUpdateSettings: (next: GameSettings) => void;
  onApplyLua: (weaponsCode: string, rulesCode: string) => Promise<string | null>;
  onApplyAlphaColliders: (collidersJson: string | null) => void;
  onRestoreBundledLua: () => Promise<{ weaponsSource: string; rulesSource: string } | null>;
  onBack: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  settings,
  weaponsLua,
  rulesLua,
  luaSourceMode,
  alphaWarning,
  alphaReleaseWarning,
  usingAlphaReleaseWasm,
  onUpdateSettings,
  onApplyLua,
  onApplyAlphaColliders,
  onRestoreBundledLua,
  onBack,
}) => {
  const [tab, setTab] = useState<'engine' | 'lua' | 'alpha' | 'alpha-release'>('engine');
  const [wCode, setWCode] = useState(weaponsLua);
  const [rCode, setRCode] = useState(rulesLua);

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-between p-4 sm:p-6 bg-slate-950/88 overflow-y-auto">
      <div className="max-w-4xl w-full mx-auto flex flex-col gap-4 my-auto">
        {/* Cabecera */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick(false);
              onBack();
            }}
            className="engine-btn px-4 py-2.5 flex items-center gap-2 text-sm font-bold text-slate-100 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-amber-400" />
            <span>GUARDAR Y VOLVER</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick(false);
                setTab('engine');
              }}
              className={`px-4 py-2 flex items-center gap-2 text-sm font-bold cursor-pointer ${
                tab === 'engine' ? 'engine-btn-primary' : 'engine-btn text-slate-200'
              }`}
            >
              <Sliders className="w-4 h-4" />
              <span>PARÁMETROS DE MOTOR</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick(false);
                setTab('lua');
              }}
              className={`px-4 py-2 flex items-center gap-2 text-sm font-bold cursor-pointer ${
                tab === 'lua' ? 'engine-btn-primary' : 'engine-btn text-slate-200'
              }`}
            >
              <Code2 className="w-4 h-4" />
              <span>SCRIPTS LUA 5.5</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick(false);
                setTab('alpha');
              }}
              className={`px-4 py-2 flex items-center gap-2 text-sm font-bold cursor-pointer ${
                tab === 'alpha' ? 'engine-btn-primary' : 'engine-btn text-slate-200'
              }`}
            >
              <FlaskConical className="w-4 h-4" />
              <span>ALPHA TESTER (RAW)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick(false);
                setTab('alpha-release');
              }}
              className={`px-4 py-2 flex items-center gap-2 text-sm font-bold cursor-pointer ${
                tab === 'alpha-release' ? 'engine-btn-primary' : 'engine-btn text-slate-200'
              }`}
            >
              <Package className="w-4 h-4" />
              <span>ALPHA RELEASE</span>
            </button>
          </div>
        </div>

        {tab === 'engine' && (
          <EngineSettingsTab settings={settings} onUpdateSettings={onUpdateSettings} />
        )}

        {tab === 'lua' && (
          <LuaEditorTab
            weaponsCode={wCode}
            rulesCode={rCode}
            onWeaponsCodeChange={setWCode}
            onRulesCodeChange={setRCode}
            onApplyLua={onApplyLua}
          />
        )}

        {tab === 'alpha' && (
          <AlphaRawTab
            luaSourceMode={luaSourceMode}
            alphaWarning={alphaWarning}
            onApplyLua={onApplyLua}
            onApplyAlphaColliders={onApplyAlphaColliders}
            onRestoreBundledLua={onRestoreBundledLua}
            onSyncedLuaSources={(weapons, rules) => {
              setWCode(weapons);
              setRCode(rules);
            }}
          />
        )}

        {tab === 'alpha-release' && (
          <AlphaReleasePanel
            alphaReleaseWarning={alphaReleaseWarning}
            usingAlphaReleaseWasm={usingAlphaReleaseWasm}
          />
        )}
      </div>
    </div>
  );
};
