/**
 * Pantalla de configuración previa a la partida ("Match Setup").
 * Permite elegir cantidad de enemigos, aliados, dificultad táctica de la IA
 * y objetivo de bajas antes de desplegar en Metropolitano, optimizada para móvil horizontal.
 */

import React from 'react';
import { ArrowLeft, Brain, Crosshair, Minus, Play, Plus, Shield, Users } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { ensureImmersiveFullscreen } from '../game/mobileDeviceBridge';
import { getBotDifficultyProfile } from '../game/rules';
import type { BotDifficulty, GameSettings } from '../game/types';

interface MatchSetupScreenProps {
  settings: GameSettings;
  onUpdateSettings: (next: GameSettings) => void;
  onBack: () => void;
  onDeploy: () => void;
}

const DIFFICULTIES: BotDifficulty[] = ['recruit', 'tactical', 'veteran', 'elite'];

export const MatchSetupScreen: React.FC<MatchSetupScreenProps> = ({
  settings,
  onUpdateSettings,
  onBack,
  onDeploy,
}) => {
  const activeProfile = getBotDifficultyProfile(settings.botDifficulty);

  const adjustHostiles = (delta: number) => {
    soundEngine.playUiClick(false);
    const next = Math.max(1, Math.min(8, settings.hostilesCount + delta));
    onUpdateSettings({ ...settings, hostilesCount: next });
  };

  const adjustAllies = (delta: number) => {
    soundEngine.playUiClick(false);
    const next = Math.max(0, Math.min(6, settings.alliesCount + delta));
    onUpdateSettings({ ...settings, alliesCount: next });
  };

  const adjustTargetScore = (delta: number) => {
    soundEngine.playUiClick(false);
    const next = Math.max(10, Math.min(40, settings.targetScore + delta));
    onUpdateSettings({ ...settings, targetScore: next });
  };

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-between px-4 py-2.5 sm:px-6 sm:py-3.5 overflow-y-auto bg-slate-950/78 backdrop-blur-xs">
      {/* Cabecera */}
      <div className="flex items-center justify-between gap-3 shrink-0 max-w-5xl w-full mx-auto">
        <button
          type="button"
          onClick={() => {
            soundEngine.playUiClick(false);
            onBack();
          }}
          className="engine-btn px-3.5 py-2 flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-200 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 text-amber-400" />
          <span>VOLVER AL MENÚ</span>
        </button>

        <div className="text-right">
          <div className="text-[10px] sm:text-[11px] font-semibold tracking-widest uppercase text-amber-400">
            Preparación Táctica · Metropolitano
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-100 leading-none mt-0.5">
            CONFIGURAR PARTIDA
          </h2>
        </div>
      </div>

      {/* Cuerpo principal en dos columnas desde md (768px) para móvil horizontal */}
      <div className="max-w-5xl w-full mx-auto my-auto py-2 grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Panel 1: Escuadrones y Objetivo */}
        <section className="engine-panel p-3.5 sm:p-4 flex flex-col gap-2.5">
          <div className="flex items-center justify-between border-b border-slate-700/70 pb-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-amber-400" />
              <h3 className="font-display text-base sm:text-lg font-bold tracking-wide text-slate-100">
                ESCUADRONES Y META
              </h3>
            </div>
            <span className="font-mono-tabular text-[11px] font-bold text-amber-400">
              {settings.alliesCount + 1} ALIADOS vs {settings.hostilesCount} HOSTILES
            </span>
          </div>

          {/* Cantidad de Enemigos */}
          <div className="engine-panel-tight px-3 py-2.5">
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="setup-hostiles-range"
                className="text-[11px] font-bold uppercase tracking-wider text-red-300"
              >
                Enemigos (Hostiles)
              </label>
              <span className="font-mono-tabular text-xs font-extrabold text-red-400">
                {settings.hostilesCount} {settings.hostilesCount === 1 ? 'Bot' : 'Bots'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Reducir enemigos"
                onClick={() => adjustHostiles(-1)}
                className="engine-btn w-8 h-8 flex items-center justify-center text-slate-200 cursor-pointer shrink-0"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <input
                id="setup-hostiles-range"
                type="range"
                min={1}
                max={8}
                step={1}
                value={settings.hostilesCount}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, hostilesCount: Number(e.target.value) })
                }
                className="w-full accent-red-500 cursor-pointer"
              />
              <button
                type="button"
                aria-label="Aumentar enemigos"
                onClick={() => adjustHostiles(1)}
                className="engine-btn w-8 h-8 flex items-center justify-center text-slate-200 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Cantidad de Aliados */}
          <div className="engine-panel-tight px-3 py-2.5">
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="setup-allies-range"
                className="text-[11px] font-bold uppercase tracking-wider text-sky-300"
              >
                Aliados en tu Escuadrón
              </label>
              <span className="font-mono-tabular text-xs font-extrabold text-sky-400">
                {settings.alliesCount} {settings.alliesCount === 1 ? 'Bot' : 'Bots'} (+ Tú)
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Reducir aliados"
                onClick={() => adjustAllies(-1)}
                className="engine-btn w-8 h-8 flex items-center justify-center text-slate-200 cursor-pointer shrink-0"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <input
                id="setup-allies-range"
                type="range"
                min={0}
                max={6}
                step={1}
                value={settings.alliesCount}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, alliesCount: Number(e.target.value) })
                }
                className="w-full accent-sky-400 cursor-pointer"
              />
              <button
                type="button"
                aria-label="Aumentar aliados"
                onClick={() => adjustAllies(1)}
                className="engine-btn w-8 h-8 flex items-center justify-center text-slate-200 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Objetivo de Bajas */}
          <div className="engine-panel-tight px-3 py-2.5">
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="setup-target-range"
                className="text-[11px] font-bold uppercase tracking-wider text-amber-300"
              >
                Objetivo de Bajas (Victoria)
              </label>
              <span className="font-mono-tabular text-xs font-extrabold text-amber-400">
                {settings.targetScore} bajas
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Reducir objetivo de bajas"
                onClick={() => adjustTargetScore(-5)}
                className="engine-btn w-8 h-8 flex items-center justify-center text-slate-200 cursor-pointer shrink-0"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <input
                id="setup-target-range"
                type="range"
                min={10}
                max={40}
                step={5}
                value={settings.targetScore}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, targetScore: Number(e.target.value) })
                }
                className="w-full accent-amber-400 cursor-pointer"
              />
              <button
                type="button"
                aria-label="Aumentar objetivo de bajas"
                onClick={() => adjustTargetScore(5)}
                className="engine-btn w-8 h-8 flex items-center justify-center text-slate-200 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* Panel 2: Inteligencia Humana y Dificultad de Bots */}
        <section className="engine-panel p-3.5 sm:p-4 flex flex-col justify-between gap-2.5">
          <div>
            <div className="flex items-center justify-between border-b border-slate-700/70 pb-2 mb-2.5">
              <div className="flex items-center gap-2">
                <Brain className="w-4 h-4 text-amber-400" />
                <h3 className="font-display text-base sm:text-lg font-bold tracking-wide text-slate-100">
                  INTELIGENCIA Y DIFICULTAD
                </h3>
              </div>
              <span className="font-mono-tabular text-[11px] font-bold text-amber-400 uppercase">
                {activeProfile.label}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {DIFFICULTIES.map((diffId) => {
                const prof = getBotDifficultyProfile(diffId);
                const selected = settings.botDifficulty === diffId;
                return (
                  <button
                    key={diffId}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      soundEngine.playUiClick(false);
                      onUpdateSettings({ ...settings, botDifficulty: diffId });
                    }}
                    className={`px-3 py-2 text-left cursor-pointer ${
                      selected ? 'engine-btn-primary' : 'engine-btn text-slate-100'
                    }`}
                  >
                    <div className="font-display text-base font-extrabold tracking-wide leading-none">
                      {prof.label.toUpperCase()}
                    </div>
                    <div
                      className={`text-[10px] mt-1 font-mono-tabular ${
                        selected ? 'opacity-90' : 'text-slate-400'
                      }`}
                    >
                      Precisión {Math.round(prof.accuracy * 100)}% · Reacción {prof.reactionSec.toFixed(2)}s
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Ficha técnica del perfil IA */}
          <div className="engine-panel-tight p-3 space-y-2">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-amber-400">
              <Shield className="w-3.5 h-3.5" />
              <span>Comportamiento Activo: {activeProfile.label}</span>
            </div>
            <p className="text-xs text-slate-300 leading-snug">
              {activeProfile.description}
            </p>
            <div className="grid grid-cols-3 gap-1.5 text-center font-mono-tabular text-[10px]">
              <div className="bg-slate-900/80 border border-slate-800 px-1.5 py-1">
                <div className="text-slate-400">REACCIÓN</div>
                <div className="text-slate-100 font-bold">{activeProfile.reactionSec.toFixed(2)} s</div>
              </div>
              <div className="bg-slate-900/80 border border-slate-800 px-1.5 py-1">
                <div className="text-slate-400">GIRO CABEZA</div>
                <div className="text-slate-100 font-bold">{activeProfile.turnSpeedRad.toFixed(1)} rad/s</div>
              </div>
              <div className="bg-slate-900/80 border border-slate-800 px-1.5 py-1">
                <div className="text-slate-400">COBERTURA</div>
                <div className="text-slate-100 font-bold">&lt; {activeProfile.coverHpThreshold} HP</div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Pie con CTA de despliegue */}
      <div className="max-w-5xl w-full mx-auto flex items-center justify-between gap-3 shrink-0">
        <div className="text-[11px] sm:text-xs text-slate-300 flex items-center gap-2">
          <Crosshair className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="hidden sm:inline">
            Rampas accesibles, pasarelas elevadas, cráteres y munición completa al reaparecer.
          </span>
          <span className="sm:hidden">
            {settings.alliesCount + 1} vs {settings.hostilesCount} · {activeProfile.label}
          </span>
        </div>
        <button
          type="button"
          data-start="true"
          onClick={() => {
            soundEngine.unlock();
            soundEngine.playUiClick(true);
            void ensureImmersiveFullscreen();
            onDeploy();
          }}
          className="engine-btn-primary px-5 py-2.5 flex items-center justify-center gap-2.5 cursor-pointer shrink-0"
        >
          <span className="font-display text-lg sm:text-xl font-extrabold tracking-wide">
            DESPLEGAR PARTIDA
          </span>
          <Play className="w-4 h-4 fill-current" />
        </button>
      </div>
    </div>
  );
};
