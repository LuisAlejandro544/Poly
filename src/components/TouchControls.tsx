/**
 * Controles táctiles fluidos optimizados para formato horizontal (Landscape).
 * Utiliza seguimiento independiente por pointerId para multitáctil real:
 * - Joystick analógico izquierdo con sprint automático al empujar al borde.
 * - Superficie derecha fluida de apuntado por arrastre.
 * - Botón de disparo que permite seguir moviendo la mira mientras disparas.
 * - Botones ergonómicos de Apuntar (ADS), Recargar, Saltar y Cambio de Arma.
 */

import React, { useRef, useState } from 'react';
import { Crosshair, Flame, RotateCw, ArrowUp } from 'lucide-react';
import type { VirtualInputState } from '../game/types';
import type { WeaponId } from '../lua/luaRuntime';
import { getNextWeaponId } from '../game/rules';

interface TouchControlsProps {
  activeWeapon: WeaponId;
  adsActive: boolean;
  onVirtualInput: (patch: Partial<VirtualInputState>) => void;
  onLookDelta: (dx: number, dy: number) => void;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  activeWeapon,
  adsActive,
  onVirtualInput,
  onLookDelta,
}) => {
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const joyPointerId = useRef<number | null>(null);
  const joyCenter = useRef({ x: 0, y: 0 });

  const lookPointerId = useRef<number | null>(null);
  const lookLast = useRef({ x: 0, y: 0 });

  const firePointerId = useRef<number | null>(null);
  const fireLast = useRef({ x: 0, y: 0 });

  const MAX_JOY_RADIUS = 48;

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (joyPointerId.current !== null) return;
    joyPointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignorado para eventos sintéticos o punteros ya liberados
    }
    const rect = e.currentTarget.getBoundingClientRect();
    joyCenter.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    updateJoystick(e.clientX, e.clientY);
  };

  const updateJoystick = (clientX: number, clientY: number) => {
    const dx = clientX - joyCenter.current.x;
    const dy = clientY - joyCenter.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, MAX_JOY_RADIUS);
    const angle = Math.atan2(dy, dx);
    const ox = Math.cos(angle) * clamped;
    const oy = Math.sin(angle) * clamped;
    setKnobOffset({ x: ox, y: oy });

    const normX = ox / MAX_JOY_RADIUS;
    const normY = -oy / MAX_JOY_RADIUS;
    onVirtualInput({
      moveX: Math.abs(normX) < 0.12 ? 0 : normX,
      moveY: Math.abs(normY) < 0.12 ? 0 : normY,
      sprint: normY > 0.82,
    });
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== joyPointerId.current) return;
    e.stopPropagation();
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== joyPointerId.current) return;
    e.stopPropagation();
    joyPointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onVirtualInput({ moveX: 0, moveY: 0, sprint: false });
  };

  // Zona derecha de apuntado por arrastre
  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== null) return;
    lookPointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignorado para eventos sintéticos
    }
    lookLast.current = { x: e.clientX, y: e.clientY };
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerId.current) return;
    const dx = e.clientX - lookLast.current.x;
    const dy = e.clientY - lookLast.current.y;
    lookLast.current = { x: e.clientX, y: e.clientY };
    onLookDelta(dx * 1.45, dy * 1.35);
  };

  const handleLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerId.current) return;
    lookPointerId.current = null;
  };

  // Botón de disparo con seguimiento simultáneo de mira
  const handleFireDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    firePointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignorado para eventos sintéticos
    }
    fireLast.current = { x: e.clientX, y: e.clientY };
    onVirtualInput({ firing: true });
  };

  const handleFireMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerId !== firePointerId.current) return;
    const dx = e.clientX - fireLast.current.x;
    const dy = e.clientY - fireLast.current.y;
    fireLast.current = { x: e.clientX, y: e.clientY };
    onLookDelta(dx * 1.3, dy * 1.2);
  };

  const handleFireUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerId !== firePointerId.current) return;
    e.stopPropagation();
    firePointerId.current = null;
    onVirtualInput({ firing: false });
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none">
      {/* Superficie táctil derecha para apuntar */}
      <div
        aria-label="Zona táctil de mira"
        onPointerDown={handleLookDown}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookUp}
        onPointerCancel={handleLookUp}
        className="pointer-events-auto absolute top-14 right-0 bottom-0 left-[44%]"
      />

      {/* Joystick analógico izquierdo (formato horizontal ergonómico) */}
      <div
        aria-label="Joystick de movimiento"
        onPointerDown={handleJoyDown}
        onPointerMove={handleJoyMove}
        onPointerUp={handleJoyUp}
        onPointerCancel={handleJoyUp}
        className="pointer-events-auto absolute left-5 bottom-[92px] w-28 h-28 sm:w-30 sm:h-30 rounded-full border-2 border-white/25 bg-slate-950/45 flex items-center justify-center touch-none"
      >
        <div
          className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-amber-500/80 border-2 border-amber-200 shadow-lg"
          style={{
            transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
          }}
        />
      </div>

      {/* Grupo ergonómico de botones de combate derechos */}
      <div className="pointer-events-auto absolute right-5 bottom-[92px] flex items-end gap-2.5">
        <div className="flex flex-col gap-2 items-end">
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Cambiar arma"
              onPointerDown={(e) => {
                e.stopPropagation();
                onVirtualInput({ switchWeaponQueued: getNextWeaponId(activeWeapon) });
              }}
              className="engine-btn px-2.5 py-2 text-[11px] font-bold text-slate-100 min-w-[66px] cursor-pointer"
            >
              {activeWeapon === 'ak47' ? 'GLOCK 18' : 'AK-47'}
            </button>

            <button
              type="button"
              aria-label="Saltar"
              onPointerDown={(e) => {
                e.stopPropagation();
                onVirtualInput({ jumpQueued: true });
              }}
              className="engine-btn w-11 h-11 flex items-center justify-center text-slate-100 cursor-pointer"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Recargar"
              onPointerDown={(e) => {
                e.stopPropagation();
                onVirtualInput({ reloadQueued: true });
              }}
              className="engine-btn w-12 h-12 flex items-center justify-center text-sky-300 cursor-pointer"
            >
              <RotateCw className="w-5 h-5" />
            </button>

            <button
              type="button"
              aria-label="Apuntar con mira"
              onPointerDown={(e) => {
                e.stopPropagation();
                onVirtualInput({ ads: !adsActive });
              }}
              className={`w-12 h-12 flex items-center justify-center cursor-pointer ${
                adsActive ? 'engine-btn-primary' : 'engine-btn text-amber-300'
              }`}
            >
              <Crosshair className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Gatillo principal táctil de disparo */}
        <button
          type="button"
          aria-label="Disparar"
          onPointerDown={handleFireDown}
          onPointerMove={handleFireMove}
          onPointerUp={handleFireUp}
          onPointerCancel={handleFireUp}
          className="w-18 h-18 sm:w-20 sm:h-20 rounded-full bg-amber-600/90 active:bg-amber-400 border-2 border-amber-200 flex flex-col items-center justify-center text-slate-950 font-display font-extrabold shadow-xl cursor-pointer touch-none"
        >
          <Flame className="w-6 h-6 sm:w-7 sm:h-7 fill-current" />
          <span className="text-[10px] sm:text-[11px] leading-none mt-0.5">FUEGO</span>
        </button>
      </div>
    </div>
  );
};
