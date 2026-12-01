/**
 * Pantalla de carga táctica del motor.
 * Muestra el progreso real de carga de Rust WebAssembly, Lua 5.5 VM y modelos Blender .glb.
 */

import React from 'react';
import type { LoadProgressState } from '../game/types';

interface LoadingScreenProps {
  progress: LoadProgressState;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ progress }) => {
  const clamped = Math.max(4, Math.min(100, progress.percent));

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col justify-between p-6 sm:p-10 bg-slate-950/95"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center justify-between border-b border-white/10 pb-4">
        <div>
          <div className="text-xs font-semibold tracking-widest text-amber-400 uppercase">
            Cargando Zona de Combate
          </div>
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-slate-100 mt-1">
            METROPOLITANO · ZONA CERO
          </h2>
        </div>
        <div className="text-right hidden sm:block">
          <div className="text-xs text-slate-400">Modo de Juego</div>
          <div className="font-display text-xl font-bold text-slate-200">
            Duelo de Escuadrones 5v5
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 my-auto max-w-4xl">
        <div className="engine-panel p-5">
          <div className="text-xs font-semibold text-amber-400 uppercase tracking-wider">
            Informe Táctico
          </div>
          <p className="text-sm text-slate-200 mt-2 leading-relaxed">
            Avanza junto a tu escuadrón azul usando las barreras de hormigón y contenedores como cobertura. Vigila los flancos de los edificios derrumbados y apunta a la cabeza para causar daño crítico.
          </p>
        </div>

        <div className="engine-panel p-5">
          <div className="text-xs font-semibold text-sky-400 uppercase tracking-wider">
            Arsenal Desplegado
          </div>
          <div className="mt-2 space-y-2 text-sm text-slate-200">
            <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
              <span className="font-semibold">AK-47 Clásica</span>
              <span className="text-xs text-slate-400 font-mono-tabular">7.62x39mm · 30 balas</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold">Glock 18</span>
              <span className="text-xs text-slate-400 font-mono-tabular">9x19mm · 950 RPM</span>
            </div>
          </div>
        </div>
      </div>

      <div className="w-full max-w-4xl mx-auto">
        <div className="flex items-center justify-between text-sm mb-2">
          <span className="font-semibold text-slate-100">{progress.stageLabel}</span>
          <span className="font-mono-tabular font-bold text-amber-400">{clamped}%</span>
        </div>
        <div className="w-full h-3.5 bg-slate-900 border border-white/15 overflow-hidden">
          <div
            className="h-full bg-amber-500 transition-transform duration-150 origin-left"
            style={{ transform: `scaleX(${clamped / 100})` }}
          />
        </div>
        <div className="text-xs text-slate-400 mt-2 font-mono-tabular">{progress.detailLabel}</div>
      </div>
    </div>
  );
};
