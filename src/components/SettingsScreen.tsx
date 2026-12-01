/**
 * Pantalla de Ajustes del Motor y Editor en Vivo de Scripts Lua 5.4.
 * Permite configurar sensibilidad, FOV, cantidad de bots, volumen,
 * modo de controles táctiles y modificar weapons.lua / match_rules.lua en caliente.
 */

import React, { useState } from 'react';
import { ArrowLeft, Check, Code2, Sliders } from 'lucide-react';
import type { GameSettings, TouchMode } from '../game/types';
import { soundEngine } from '../audio/soundEngine';

interface SettingsScreenProps {
  settings: GameSettings;
  weaponsLua: string;
  rulesLua: string;
  onUpdateSettings: (next: GameSettings) => void;
  onApplyLua: (weaponsCode: string, rulesCode: string) => Promise<string | null>;
  onBack: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  settings,
  weaponsLua,
  rulesLua,
  onUpdateSettings,
  onApplyLua,
  onBack,
}) => {
  const [tab, setTab] = useState<'engine' | 'lua'>('engine');
  const [wCode, setWCode] = useState(weaponsLua);
  const [rCode, setRCode] = useState(rulesLua);
  const [luaMessage, setLuaMessage] = useState<string | null>(null);

  const handleApplyLua = async () => {
    soundEngine.playUiClick(true);
    const err = await onApplyLua(wCode, rCode);
    if (err) {
      setLuaMessage(`Error Lua: ${err}`);
    } else {
      setLuaMessage('Scripts Lua 5.4 compilados y aplicados en el motor.');
    }
  };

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

          <div className="flex items-center gap-2">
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
              <span>SCRIPTS LUA 5.4</span>
            </button>
          </div>
        </div>

        {tab === 'engine' ? (
          <div className="engine-panel p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-5">
            <RangeControl
              label="Sensibilidad de Mira"
              valueDisplay={settings.sensitivity.toFixed(2)}
              min={0.3}
              max={2.5}
              step={0.05}
              value={settings.sensitivity}
              onChange={(v) => onUpdateSettings({ ...settings, sensitivity: v })}
            />
            <RangeControl
              label="Campo de Visión (FOV)"
              valueDisplay={`${settings.fov}°`}
              min={60}
              max={95}
              step={1}
              value={settings.fov}
              onChange={(v) => onUpdateSettings({ ...settings, fov: v })}
            />
            <RangeControl
              label="Bots por Escuadrón"
              valueDisplay={`${settings.botsPerTeam} Aliados · ${settings.botsPerTeam + 1} Hostiles`}
              min={2}
              max={6}
              step={1}
              value={settings.botsPerTeam}
              onChange={(v) => onUpdateSettings({ ...settings, botsPerTeam: v })}
            />
            <RangeControl
              label="Objetivo de Bajas"
              valueDisplay={`${settings.targetScore} bajas`}
              min={10}
              max={40}
              step={5}
              value={settings.targetScore}
              onChange={(v) => onUpdateSettings({ ...settings, targetScore: v })}
            />
            <RangeControl
              label="Volumen de Audio WebAudio"
              valueDisplay={`${Math.round(settings.volume * 100)}%`}
              min={0}
              max={1}
              step={0.05}
              value={settings.volume}
              onChange={(v) => onUpdateSettings({ ...settings, volume: v })}
            />

            <div>
              <div className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
                Controles Táctiles en Pantalla
              </div>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { id: 'auto', label: 'Automático' },
                  { id: 'always', label: 'Siempre' },
                  { id: 'off', label: 'Ocultos' },
                ] as Array<{ id: TouchMode; label: string }>).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick(false);
                      onUpdateSettings({ ...settings, touchMode: opt.id });
                    }}
                    className={`py-2 px-2 text-xs font-bold cursor-pointer ${
                      settings.touchMode === opt.id
                        ? 'engine-btn-primary'
                        : 'engine-btn text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="engine-panel p-5 flex flex-col gap-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="lua-weapons-editor" className="block text-xs font-semibold text-amber-400 mb-1.5">
                  /scripts/weapons.lua
                </label>
                <textarea
                  id="lua-weapons-editor"
                  value={wCode}
                  onChange={(e) => setWCode(e.target.value)}
                  spellCheck={false}
                  className="w-full h-56 bg-slate-950 border border-white/15 p-3 text-xs font-mono-tabular text-slate-200 focus:outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label htmlFor="lua-rules-editor" className="block text-xs font-semibold text-sky-400 mb-1.5">
                  /scripts/match_rules.lua
                </label>
                <textarea
                  id="lua-rules-editor"
                  value={rCode}
                  onChange={(e) => setRCode(e.target.value)}
                  spellCheck={false}
                  className="w-full h-56 bg-slate-950 border border-white/15 p-3 text-xs font-mono-tabular text-slate-200 focus:outline-none focus:border-sky-400"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-300">
                {luaMessage ?? 'Puedes editar daño, cadencia o reglas de partida y aplicarlas al instante.'}
              </div>
              <button
                type="button"
                onClick={handleApplyLua}
                className="engine-btn-primary px-5 py-2.5 flex items-center gap-2 text-sm font-extrabold cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>APLICAR SCRIPTS LUA</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const RangeControl: React.FC<{
  label: string;
  valueDisplay: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (val: number) => void;
}> = ({ label, valueDisplay, min, max, step, value, onChange }) => (
  <div>
    <div className="flex items-center justify-between text-xs mb-2">
      <span className="font-semibold text-slate-300 uppercase tracking-wider">{label}</span>
      <span className="font-mono-tabular font-bold text-amber-400">{valueDisplay}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-amber-500 cursor-pointer"
    />
  </div>
);
