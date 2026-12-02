/**
 * Pantalla de Ajustes del Motor, Editor en Vivo Lua 5.5 y Canal Alpha Tester (GitHub Raw).
 * Permite configurar sensibilidad, FOV, cantidad de bots, volumen,
 * controles táctiles, editar weapons.lua / match_rules.lua en caliente
 * y descargar parches experimentales desde https://github.com/LuisAlejandro544/Poly.
 */

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Code2,
  Download,
  FlaskConical,
  HardDrive,
  Package,
  RotateCcw,
  Sliders,
} from 'lucide-react';
import { AlphaReleasePanel } from './AlphaReleasePanel';
import type { FpsLimit, GameSettings, GraphicsQuality, TouchMode } from '../game/types';
import {
  clearAlphaRawOverrides,
  GITHUB_REPO_URL,
  loadAlphaRawState,
  saveAlphaRawState,
  syncAlphaRawFromGithub,
  type AlphaRawState,
} from '../game/alphaRawUpdater';
import {
  fetchNativeStorageStats,
  type NativeStorageStats,
} from '../game/nativeStorageBridge';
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
  const [luaMessage, setLuaMessage] = useState<string | null>(null);

  const [alphaState, setAlphaState] = useState<AlphaRawState>(() => loadAlphaRawState());
  const [alphaBusy, setAlphaBusy] = useState(false);
  const [alphaStatusMsg, setAlphaStatusMsg] = useState<string | null>(alphaWarning);
  const [alphaStatusIsError, setAlphaStatusIsError] = useState(Boolean(alphaWarning));
  const [storageStats, setStorageStats] = useState<NativeStorageStats | null>(null);

  useEffect(() => {
    if (tab === 'alpha') {
      void fetchNativeStorageStats().then(setStorageStats);
    }
  }, [tab]);

  const handleApplyLua = async () => {
    soundEngine.playUiClick(true);
    const err = await onApplyLua(wCode, rCode);
    if (err) {
      setLuaMessage(`Error Lua: ${err}`);
    } else {
      setLuaMessage('Scripts Lua 5.5 compilados y aplicados en el motor.');
    }
  };

  const handleAcceptTermsChange = (accepted: boolean) => {
    soundEngine.playUiClick(false);
    const next = saveAlphaRawState({
      ...alphaState,
      acceptedTerms: accepted,
      enabled: accepted ? alphaState.enabled : false,
    });
    setAlphaState(next);
  };

  const handleToggleAutoAlpha = (enabled: boolean) => {
    soundEngine.playUiClick(false);
    const next = saveAlphaRawState({
      ...alphaState,
      enabled: alphaState.acceptedTerms ? enabled : false,
    });
    setAlphaState(next);
  };

  const handleSyncAlphaRaw = async () => {
    if (!alphaState.acceptedTerms || alphaBusy) return;
    soundEngine.playUiClick(true);
    setAlphaBusy(true);
    setAlphaStatusMsg('Descargando últimos scripts desde GitHub Raw (rama main)...');
    setAlphaStatusIsError(false);

    try {
      const result = await syncAlphaRawFromGithub();
      const luaErr = await onApplyLua(result.weaponsLua, result.rulesLua);
      if (luaErr) {
        const updated = saveAlphaRawState({
          ...result.state,
          lastError: luaErr,
        });
        setAlphaState(updated);
        setAlphaStatusMsg(
          `Descargado, pero Lua 5.5 rechazó el script experimental: ${luaErr}. Puedes restaurar la versión estable.`
        );
        setAlphaStatusIsError(true);
      } else {
        setWCode(result.weaponsLua);
        setRCode(result.rulesLua);
        onApplyAlphaColliders(result.collidersJson);
        setAlphaState(result.state);
        void fetchNativeStorageStats().then(setStorageStats);
        const shaLabel = result.commitSha ? ` · commit ${result.commitSha}` : '';
        const msgLabel = result.commitMessage ? ` ("${result.commitMessage}")` : '';
        setAlphaStatusMsg(
          `Parche Alpha Raw descargado y aplicado en caliente${shaLabel}${msgLabel}.`
        );
        setAlphaStatusIsError(false);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setAlphaState(loadAlphaRawState());
      setAlphaStatusMsg(message);
      setAlphaStatusIsError(true);
    } finally {
      setAlphaBusy(false);
    }
  };

  const handleRestoreStable = async () => {
    if (alphaBusy) return;
    soundEngine.playUiClick(false);
    setAlphaBusy(true);
    try {
      const next = await clearAlphaRawOverrides();
      setAlphaState(next);
      const bundled = await onRestoreBundledLua();
      onApplyAlphaColliders(null);
      if (bundled) {
        setWCode(bundled.weaponsSource);
        setRCode(bundled.rulesSource);
      }
      void fetchNativeStorageStats().then(setStorageStats);
      setAlphaStatusMsg('Versión estable local restaurada correctamente.');
      setAlphaStatusIsError(false);
    } catch (err) {
      setAlphaStatusMsg(err instanceof Error ? err.message : String(err));
      setAlphaStatusIsError(true);
    } finally {
      setAlphaBusy(false);
    }
  };

  const activeSourceLabel =
    luaSourceMode === 'alpha-raw'
      ? 'Alpha Raw (GitHub main)'
      : luaSourceMode === 'alpha-fallback'
        ? 'Estable Local (respaldo tras fallo Alpha)'
        : 'Estable Empaquetada';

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

            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-semibold text-slate-300 uppercase tracking-wider">
                  Calidad Gráfica 3D
                </span>
                <span className="font-mono-tabular font-bold text-amber-400">
                  {settings.graphicsQuality === 'low'
                    ? 'Sin sombras · Máx. fluidez'
                    : settings.graphicsQuality === 'medium'
                      ? 'Sombras 512px · Equilibrada'
                      : 'Sombras 1024px · Máx. detalle'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { id: 'low', label: 'Baja' },
                  { id: 'medium', label: 'Media' },
                  { id: 'high', label: 'Alta' },
                ] as Array<{ id: GraphicsQuality; label: string }>).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick(false);
                      onUpdateSettings({ ...settings, graphicsQuality: opt.id });
                    }}
                    className={`py-2 px-2 text-xs font-bold cursor-pointer ${
                      settings.graphicsQuality === opt.id
                        ? 'engine-btn-primary'
                        : 'engine-btn text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-semibold text-slate-300 uppercase tracking-wider">
                  Límite de FPS
                </span>
                <span className="font-mono-tabular font-bold text-amber-400">
                  {settings.fpsLimit === 30 ? '30 FPS · Ahorro batería' : '60 FPS · Fluido'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {([
                  { id: 30, label: '30 FPS' },
                  { id: 60, label: '60 FPS' },
                ] as Array<{ id: FpsLimit; label: string }>).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick(false);
                      onUpdateSettings({ ...settings, fpsLimit: opt.id });
                    }}
                    className={`py-2 px-2 text-xs font-bold cursor-pointer ${
                      settings.fpsLimit === opt.id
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
        )}

        {tab === 'lua' && (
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

        {tab === 'alpha' && (
          <div className="engine-panel p-5 sm:p-6 flex flex-col gap-4">
            <div className="border border-amber-500/40 bg-amber-950/25 p-4 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                <div className="font-bold text-amber-300 uppercase tracking-wide mb-1">
                  Canal Experimental Alpha Tester · GitHub Raw
                </div>
                <p>
                  Al unirte como Alpha Tester puedes descargar archivos en vivo (scripts Lua 5.5 de armas,
                  reglas de combate y colisiones del mapa) directamente desde la rama{' '}
                  <span className="font-mono-tabular text-amber-300">main</span> de{' '}
                  <a
                    href={GITHUB_REPO_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline text-sky-300 hover:text-sky-200"
                  >
                    github.com/LuisAlejandro544/Poly
                  </a>{' '}
                  sin reinstalar el APK.
                </p>
                <p className="text-slate-300 mt-1.5">
                  Estás sujeto a cambios experimentales que pueden romper partidas o presentar errores antes
                  de llegar a la versión estable, pero probarás las novedades primero que todos.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs bg-slate-900/70 border border-white/10 p-3.5">
              <div>
                <span className="text-slate-400 block uppercase tracking-wider">Canal activo</span>
                <span className="font-semibold text-slate-100">{activeSourceLabel}</span>
              </div>
              <div>
                <span className="text-slate-400 block uppercase tracking-wider">Última sincronización Raw</span>
                <span className="font-mono-tabular text-slate-100">
                  {alphaState.lastSyncIso
                    ? `${new Date(alphaState.lastSyncIso).toLocaleString('es-ES')}${
                        alphaState.lastCommitSha ? ` · ${alphaState.lastCommitSha}` : ''
                      }`
                    : 'Sin descargas todavía'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 flex items-center gap-1 uppercase tracking-wider">
                  <HardDrive className="w-3.5 h-3.5 text-sky-400" />
                  <span>Disco / Caché</span>
                </span>
                <span className="font-mono-tabular text-slate-100">
                  {storageStats
                    ? `${storageStats.backend === 'tauri-fs' ? 'Nativo APK' : 'Web Local'} · ${storageStats.fileCount} arch. (${Math.max(1, Math.round(storageStats.totalBytes / 1024))} KB)`
                    : 'Calculando...'}
                </span>
              </div>
            </div>

            <label className="flex items-start gap-3 p-3 bg-slate-900/60 border border-white/10 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={alphaState.acceptedTerms}
                onChange={(e) => handleAcceptTermsChange(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-amber-500 cursor-pointer"
              />
              <span className="text-xs sm:text-sm text-slate-200">
                Acepto ser Alpha Tester y comprendo que descargar archivos en crudo (Raw) desde GitHub puede
                provocar fallos o cambios sin previo aviso.
              </span>
            </label>

            <label
              className={`flex items-start gap-3 p-3 bg-slate-900/40 border border-white/10 select-none ${
                alphaState.acceptedTerms ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'
              }`}
            >
              <input
                type="checkbox"
                disabled={!alphaState.acceptedTerms}
                checked={alphaState.enabled}
                onChange={(e) => handleToggleAutoAlpha(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-sky-400"
              />
              <span className="text-xs sm:text-sm text-slate-300">
                Mantener activos los archivos descargados desde GitHub Raw al abrir la aplicación.
              </span>
            </label>

            {alphaStatusMsg && (
              <div
                className={`p-3 text-xs border ${
                  alphaStatusIsError
                    ? 'border-red-500/40 bg-red-950/35 text-red-200'
                    : 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                }`}
              >
                {alphaStatusMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                disabled={alphaBusy}
                onClick={() => void handleRestoreStable()}
                className="engine-btn px-4 py-2.5 flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-200 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-4 h-4 text-sky-400" />
                <span>RESTAURAR VERSIÓN ESTABLE</span>
              </button>

              <button
                type="button"
                disabled={!alphaState.acceptedTerms || alphaBusy}
                onClick={() => void handleSyncAlphaRaw()}
                className="engine-btn-primary px-5 py-2.5 flex items-center gap-2 text-xs sm:text-sm font-extrabold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Download className="w-4 h-4" />
                <span>{alphaBusy ? 'DESCARGANDO RAW...' : 'DESCARGAR DESDE GITHUB RAW'}</span>
              </button>
            </div>
          </div>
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
