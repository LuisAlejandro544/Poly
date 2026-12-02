/**
 * Modales de Pausa y Fin de Partida (Victoria / Derrota) adaptados a móvil horizontal.
 */

import React from 'react';
import { Play, RotateCcw, Home, Trophy, ShieldAlert } from 'lucide-react';
import type { HudSnapshot } from '../game/types';
import { computeAccuracyPercent, formatMatchClock } from '../game/rules';
import { soundEngine } from '../audio/soundEngine';

interface PauseModalProps {
  onResume: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({ onResume, onRestart, onMainMenu }) => (
  <div
    className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-4 bg-black/70 overflow-y-auto"
    role="dialog"
    aria-modal="true"
    aria-labelledby="pause-title"
  >
    <div className="engine-panel max-w-sm w-full p-5 sm:p-6 text-center my-auto max-h-[92vh] overflow-y-auto">
      <div className="text-xs font-bold text-amber-400 uppercase tracking-widest">
        Simulación en Pausa
      </div>
      <h2 id="pause-title" className="font-display text-3xl font-extrabold text-slate-100 mt-1">
        MENÚ DE PAUSA
      </h2>

      <div className="flex flex-col gap-2.5 mt-5">
        <button
          type="button"
          onClick={() => {
            soundEngine.playUiClick(true);
            onResume();
          }}
          className="engine-btn-primary w-full py-3 px-4 flex items-center justify-center gap-2 font-display text-xl font-extrabold cursor-pointer"
        >
          <Play className="w-5 h-5 fill-current" />
          <span>REANUDAR</span>
        </button>

        <button
          type="button"
          onClick={() => {
            soundEngine.playUiClick(false);
            onRestart();
          }}
          className="engine-btn w-full py-2.5 px-4 flex items-center justify-center gap-2 font-display text-lg font-bold text-slate-100 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4 text-sky-400" />
          <span>REINICIAR PARTIDA</span>
        </button>

        <button
          type="button"
          onClick={() => {
            soundEngine.playUiClick(false);
            onMainMenu();
          }}
          className="engine-btn w-full py-2.5 px-4 flex items-center justify-center gap-2 font-display text-lg font-bold text-slate-300 cursor-pointer"
        >
          <Home className="w-4 h-4" />
          <span>SALIR AL MENÚ</span>
        </button>
      </div>
    </div>
  </div>
);

interface MatchEndModalProps {
  hud: HudSnapshot;
  onPlayAgain: () => void;
  onMainMenu: () => void;
}

export const MatchEndModal: React.FC<MatchEndModalProps> = ({ hud, onPlayAgain, onMainMenu }) => {
  const victory = hud.winnerTeam === 'ally';
  const accuracy = computeAccuracyPercent(hud.shotsFired, hud.shotsHit);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-4 bg-black/75 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="match-end-title"
    >
      <div className="engine-panel max-w-xl w-full p-4 sm:p-5 my-auto max-h-[94vh] overflow-y-auto">
        <div className="flex items-center gap-3 border-b border-white/10 pb-2.5">
          {victory ? (
            <Trophy className="w-6 h-6 text-amber-400 shrink-0" />
          ) : (
            <ShieldAlert className="w-6 h-6 text-red-400 shrink-0" />
          )}
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
              {hud.gameMode === 'conquest64'
                ? `Guerra de Trincheras 64 vs 64 · ${hud.playerFaction === 'invader' ? 'Invasores' : 'Defensores'}`
                : 'Metropolitano · Resultado Final'}
            </div>
            <h2
              id="match-end-title"
              className={`font-display text-2xl sm:text-3xl font-extrabold leading-none mt-0.5 ${
                victory ? 'text-amber-400' : 'text-red-400'
              }`}
            >
              {victory
                ? hud.gameMode === 'conquest64'
                  ? 'VICTORIA DE CONQUISTA'
                  : 'VICTORIA DE ESCUADRÓN'
                : 'DERROTA TÁCTICA'}
            </h2>
          </div>
        </div>

        <div className="flex items-center justify-between my-2.5 bg-slate-900/80 px-4 py-1.5 border border-white/10">
          <span className="font-mono-tabular text-sky-400 font-bold text-sm">
            {hud.gameMode === 'conquest64'
              ? `PUNTOS ALIADOS ${hud.alliedScore} / ${hud.targetScore}`
              : `ALIADOS ${hud.alliedScore}`}
          </span>
          <span className="font-mono-tabular text-xs text-slate-400">
            {formatMatchClock(hud.matchTime)}
          </span>
          <span className="font-mono-tabular text-red-400 font-bold text-sm">
            {hud.gameMode === 'conquest64'
              ? `PUNTOS HOSTILES ${hud.hostileScore} / ${hud.targetScore}`
              : `HOSTILES ${hud.hostileScore}`}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
          <MetricTile label="Eliminaciones" value={`${hud.kills}`} />
          <MetricTile label="Bajas Sufridas" value={`${hud.deaths}`} />
          <MetricTile label="Precisión" value={`${accuracy}%`} />
          <MetricTile label="Cabeza" value={`${hud.headshots}`} />
        </div>

        <div className="mt-2.5 flex items-center justify-between text-xs border-t border-white/10 pt-2">
          <span className="text-slate-400">Puntuación calculada en Lua 5.5</span>
          <span className="font-mono-tabular font-bold text-amber-300 text-base">
            {hud.matchRating} PTS
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 mt-3">
          <button
            type="button"
            data-start="true"
            onClick={() => {
              soundEngine.playUiClick(true);
              onPlayAgain();
            }}
            className="engine-btn-primary flex-1 py-2 px-4 font-display text-lg font-extrabold cursor-pointer"
          >
            JUGAR DE NUEVO
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick(false);
              onMainMenu();
            }}
            className="engine-btn py-2 px-4 font-display text-base font-bold text-slate-200 cursor-pointer"
          >
            MENÚ PRINCIPAL
          </button>
        </div>
      </div>
    </div>
  );
};

const MetricTile: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="bg-slate-900/70 border border-white/10 px-3 py-1.5">
    <div className="text-[10px] text-slate-400 uppercase">{label}</div>
    <div className="font-mono-tabular text-lg font-bold text-slate-100 mt-0.5">{value}</div>
  </div>
);
