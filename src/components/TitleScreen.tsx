/**
 * Pantalla de Título estilo motor de videojuegos sobre el sobrevuelo 3D en vivo
 * del mapa destruido "Metropolitano". Incluye emblema SVG vectorial y navegación
 * hacia Despliegue, Armería, Ajustes de Motor y Controles.
 */

import React from 'react';
import { Crosshair, Play, Settings, Shield, SlidersHorizontal } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';

interface TitleScreenProps {
  onPlay: () => void;
  onOpenArmory: () => void;
  onOpenSettings: () => void;
  onOpenControls: () => void;
  isLandscapePrompt?: boolean;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  onPlay,
  onOpenArmory,
  onOpenSettings,
  onOpenControls,
}) => {
  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 sm:p-8 lg:p-10">
      {/* Viñeta lateral izquierda para legibilidad sobre el mapa 3D */}
      <div
        className="fixed inset-0 -z-10 pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(8,11,15,0.92) 0%, rgba(8,11,15,0.68) 42%, rgba(8,11,15,0.18) 100%)',
        }}
      />

      {/* Cabecera de título con emblema SVG vectorial */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <svg
            viewBox="0 0 64 64"
            className="w-12 h-12 sm:w-14 sm:h-14 shrink-0"
            aria-hidden="true"
          >
            <polygon
              points="32,3 59,18 59,46 32,61 5,46 5,18"
              fill="#11161d"
              stroke="#f59e0b"
              strokeWidth="2.5"
            />
            <circle cx="32" cy="32" r="14" fill="none" stroke="#eef2f6" strokeWidth="2" />
            <line x1="32" y1="10" x2="32" y2="23" stroke="#f59e0b" strokeWidth="2.5" />
            <line x1="32" y1="41" x2="32" y2="54" stroke="#f59e0b" strokeWidth="2.5" />
            <line x1="10" y1="32" x2="23" y2="32" stroke="#f59e0b" strokeWidth="2.5" />
            <line x1="41" y1="32" x2="54" y2="32" stroke="#f59e0b" strokeWidth="2.5" />
            <circle cx="32" cy="32" r="3" fill="#f59e0b" />
          </svg>
          <div>
            <div className="text-xs font-medium tracking-widest text-amber-400 uppercase">
              Operación Táctica 3D · Escuadrón vs Escuadrón
            </div>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-slate-100 leading-none mt-0.5">
              METROPOLITANO
            </h1>
          </div>
        </div>
      </div>

      {/* Menú principal estilo motor de juegos (izquierda) + Ficha del mapa (derecha inferior) */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 my-auto">
        <nav aria-label="Menú principal" className="pointer-events-auto flex flex-col gap-3 w-full max-w-xs">
          <button
            type="button"
            data-start="true"
            onClick={() => {
              soundEngine.unlock();
              soundEngine.playUiClick(true);
              onPlay();
            }}
            className="engine-btn-primary w-full px-6 py-4 flex items-center justify-between text-left cursor-pointer"
          >
            <div>
              <div className="font-display text-2xl font-extrabold tracking-wide leading-none">
                JUGAR PARTIDA
              </div>
              <div className="text-xs font-semibold opacity-80 mt-1">
                Desplegar en Metropolitano · 5 vs 5 Bots
              </div>
            </div>
            <Play className="w-6 h-6 fill-current shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.unlock();
              soundEngine.playUiClick(false);
              onOpenArmory();
            }}
            className="engine-btn w-full px-5 py-3.5 flex items-center justify-between text-slate-100 cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Crosshair className="w-5 h-5 text-amber-400 shrink-0" />
              <span className="font-display text-xl font-bold tracking-wide">ARMERÍA 3D</span>
            </div>
            <span className="text-xs text-slate-400">AK-47 · Glock 18</span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.unlock();
              soundEngine.playUiClick(false);
              onOpenSettings();
            }}
            className="engine-btn w-full px-5 py-3.5 flex items-center justify-between text-slate-100 cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Settings className="w-5 h-5 text-sky-400 shrink-0" />
              <span className="font-display text-xl font-bold tracking-wide">AJUSTES Y LUA</span>
            </div>
            <span className="text-xs text-slate-400">Motor · Scripts</span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.unlock();
              soundEngine.playUiClick(false);
              onOpenControls();
            }}
            className="engine-btn w-full px-5 py-3 flex items-center justify-between text-slate-200 cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <SlidersHorizontal className="w-5 h-5 text-slate-300 shrink-0" />
              <span className="font-display text-lg font-bold tracking-wide">CONTROLES</span>
            </div>
            <span className="text-xs text-slate-400">Táctil · Teclado</span>
          </button>
        </nav>

        {/* Resumen táctico de zona */}
        <div className="hidden md:block engine-panel px-5 py-4 max-w-sm text-right">
          <div className="flex items-center justify-end gap-2 text-xs text-amber-400 font-semibold uppercase tracking-wider">
            <Shield className="w-4 h-4" />
            <span>Sector Activo: Metropolitano</span>
          </div>
          <p className="text-sm text-slate-300 mt-1.5 leading-relaxed">
            Avenida urbana destruida con cobertura de barreras New Jersey, contenedores y estación central de metro. Combate por escuadrones con bots aliados y enemigos.
          </p>
          <div className="mt-2.5 text-xs text-slate-400 font-mono-tabular">
            Rust WebAssembly · Lua 5.5 · Blender GLB
          </div>
        </div>
      </div>

      {/* Línea limpia inferior de controles */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
        <span>
          WASD Mover · Ratón Apuntar · R Recargar · 1 / 2 Cambiar Arma · Táctil Horizontal Activo
        </span>
        <span className="text-slate-400">Pulsa Enter o JUGAR PARTIDA para iniciar</span>
      </div>
    </div>
  );
};
