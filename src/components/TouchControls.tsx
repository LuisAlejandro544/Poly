/**
 * Controles táctiles ergonómicos optimizados para móvil horizontal (Landscape).
 * Incluye:
 * - Joystick analógico amplio izquierdo (esprinta al empujar al borde).
 * - Zona derecha de apuntado por arrastre.
 * - Botón FUEGO + MIRA + RECARGAR + SALTAR + Cambio de arma extensible.
 * - Botones táctiles dedicados de postura: AGACHAR y ACOSTAR (con retorno fluido al tocar de nuevo).
 */

import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Crosshair,
  Flame,
  Minus,
  RefreshCw,
  RotateCw,
} from 'lucide-react';
import type { PlayerStance, VirtualInputState, WeaponHudMeta } from '../game/types';
import type { WeaponId } from '../lua/luaRuntime';
import { getNextWeaponId } from '../game/rules';

interface TouchControlsProps {
  activeWeapon: WeaponId;
  weaponOrder: WeaponId[];
  weaponMeta: Record<WeaponId, WeaponHudMeta>;
  stance: PlayerStance;
  adsActive: boolean;
  onVirtualInput: (patch: Partial<VirtualInputState>) => void;
  onLookDelta: (dx: number, dy: number) => void;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  activeWeapon,
  weaponOrder,
  weaponMeta,
  stance,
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

  const MAX_JOY_RADIUS = 52;
  const nextWeaponId = getNextWeaponId(activeWeapon, weaponOrder);
  const nextWeaponLabel = weaponMeta[nextWeaponId]?.name ?? nextWeaponId.toUpperCase();

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (joyPointerId.current !== null) return;
    joyPointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignorado para eventos sintéticos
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
        className="pointer-events-auto absolute top-14 right-0 bottom-0 left-[40%]"
      />

      {/* Joystick analógico amplio en la esquina inferior izquierda */}
      <div
        aria-label="Joystick de movimiento"
        onPointerDown={handleJoyDown}
        onPointerMove={handleJoyMove}
        onPointerUp={handleJoyUp}
        onPointerCancel={handleJoyUp}
        className="pointer-events-auto absolute left-5 bottom-4 w-36 h-36 rounded-full border-2 border-white/25 bg-slate-950/45 flex items-center justify-center touch-none"
      >
        <div
          className="w-16 h-16 rounded-full bg-amber-500/85 border-2 border-amber-200 shadow-lg"
          style={{
            transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
          }}
        />
      </div>

      {/* Botones táctiles de postura junto al lado izquierdo del pulgar derecho */}
      <button
        type="button"
        aria-label="Agacharse o levantarse"
        onPointerDown={(e) => {
          e.stopPropagation();
          onVirtualInput({ crouchToggleQueued: true });
        }}
        className={`pointer-events-auto absolute left-6 bottom-[174px] w-14 h-14 flex flex-col items-center justify-center cursor-pointer ${
          stance === 'crouch' ? 'engine-btn-primary' : 'engine-btn text-slate-200'
        }`}
      >
        <ArrowDown className="w-5 h-5" />
        <span className="text-[8px] font-bold leading-none mt-0.5">AGACHAR</span>
      </button>

      <button
        type="button"
        aria-label="Acostarse o levantarse"
        onPointerDown={(e) => {
          e.stopPropagation();
          onVirtualInput({ proneToggleQueued: true });
        }}
        className={`pointer-events-auto absolute left-[92px] bottom-[174px] w-14 h-14 flex flex-col items-center justify-center cursor-pointer ${
          stance === 'prone' ? 'engine-btn-primary' : 'engine-btn text-slate-200'
        }`}
      >
        <Minus className="w-5 h-5" />
        <span className="text-[8px] font-bold leading-none mt-0.5">ACOSTAR</span>
      </button>

      {/* Gatillo principal amplio en la esquina inferior derecha */}
      <button
        type="button"
        aria-label="Disparar"
        onPointerDown={handleFireDown}
        onPointerMove={handleFireMove}
        onPointerUp={handleFireUp}
        onPointerCancel={handleFireUp}
        className="pointer-events-auto absolute right-5 bottom-4 w-24 h-24 rounded-full bg-amber-600/92 active:bg-amber-400 border-2 border-amber-200 flex flex-col items-center justify-center text-slate-950 font-display font-extrabold shadow-xl cursor-pointer touch-none"
      >
        <Flame className="w-8 h-8 fill-current" />
        <span className="text-xs leading-none mt-0.5 tracking-wide">FUEGO</span>
      </button>

      {/* Apuntar (ADS) a la izquierda del gatillo */}
      <button
        type="button"
        aria-label="Apuntar con mira"
        onPointerDown={(e) => {
          e.stopPropagation();
          onVirtualInput({ ads: !adsActive });
        }}
        className={`pointer-events-auto absolute right-[132px] bottom-5 w-15 h-15 flex flex-col items-center justify-center cursor-pointer ${
          adsActive ? 'engine-btn-primary' : 'engine-btn text-amber-300'
        }`}
      >
        <Crosshair className="w-6 h-6" />
        <span className="text-[9px] font-bold leading-none mt-0.5">MIRA</span>
      </button>

      {/* Saltar / Levantarse encima del gatillo */}
      <button
        type="button"
        aria-label="Saltar o levantarse"
        onPointerDown={(e) => {
          e.stopPropagation();
          onVirtualInput({ jumpQueued: true });
        }}
        className="pointer-events-auto absolute right-7 bottom-[128px] w-15 h-15 engine-btn flex flex-col items-center justify-center text-slate-100 cursor-pointer"
      >
        <ArrowUp className="w-6 h-6" />
        <span className="text-[9px] font-bold leading-none mt-0.5">
          {stance === 'stand' ? 'SALTAR' : 'ARRIBA'}
        </span>
      </button>

      {/* Recargar encima de MIRA */}
      <button
        type="button"
        aria-label="Recargar"
        onPointerDown={(e) => {
          e.stopPropagation();
          onVirtualInput({ reloadQueued: true });
        }}
        className="pointer-events-auto absolute right-[132px] bottom-[96px] w-15 h-15 engine-btn flex flex-col items-center justify-center text-sky-300 cursor-pointer"
      >
        <RotateCw className="w-6 h-6" />
        <span className="text-[9px] font-bold leading-none mt-0.5">RECARGAR</span>
      </button>

      {/* Cambiar arma en arco superior izquierdo del cluster derecho */}
      <button
        type="button"
        aria-label="Cambiar arma"
        onPointerDown={(e) => {
          e.stopPropagation();
          onVirtualInput({ switchWeaponQueued: nextWeaponId });
        }}
        className="pointer-events-auto absolute right-[132px] bottom-[172px] h-11 px-3.5 engine-btn flex items-center gap-1.5 text-xs font-bold text-slate-100 cursor-pointer"
      >
        <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
        <span>{nextWeaponLabel}</span>
      </button>
    </div>
  );
};
