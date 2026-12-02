/**
 * Ventana modal con la guía de controles táctiles móviles en formato horizontal.
 */

import React from 'react';
import { X } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';

interface ControlsModalProps {
  onClose: () => void;
}

export const ControlsModal: React.FC<ControlsModalProps> = ({ onClose }) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="controls-title"
    >
      <div className="engine-panel max-w-2xl w-full p-4 sm:p-5 my-auto max-h-[94vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-white/10 pb-2">
          <h2 id="controls-title" className="font-display text-xl sm:text-2xl font-extrabold text-slate-100">
            CONTROLES TÁCTILES
          </h2>
          <button
            type="button"
            aria-label="Cerrar controles"
            onClick={() => {
              soundEngine.playUiClick(false);
              onClose();
            }}
            className="engine-btn p-1.5 text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-2.5 text-sm">
          <div className="text-[11px] font-bold text-amber-400 uppercase tracking-wider mb-2">
            Formato Horizontal (Móvil / Tablet)
          </div>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-slate-300 text-xs leading-snug">
            <li>
              <strong className="text-slate-100">Joystick Izquierdo:</strong> Desliza para caminar; empuja al borde superior para esprintar automáticamente.
            </li>
            <li>
              <strong className="text-slate-100">Zona Derecha de Mira:</strong> Desliza el pulgar en la mitad derecha de la pantalla para apuntar con precisión.
            </li>
            <li>
              <strong className="text-slate-100">Botón FUEGO:</strong> Mantén pulsado para disparar en ráfaga y desliza mientras disparas para seguir objetivos.
            </li>
            <li>
              <strong className="text-slate-100">MIRA (ADS) y Recarga:</strong> Toca MIRA para apuntar con zoom táctico o RECARGAR para reponer el cargador.
            </li>
            <li>
              <strong className="text-slate-100">AGACHAR y ACOSTAR:</strong> Reduce tu silueta y mejora la precisión; toca de nuevo o pulsa ARRIBA para levantarte.
            </li>
            <li>
              <strong className="text-slate-100">SALTAR y Cambio de Arma:</strong> Alterna con enfunde/desenfunde entre AK-47, MP40, AWM .338, MG42 y Glock 18.
            </li>
          </ul>
        </div>

        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick(true);
              onClose();
            }}
            className="engine-btn-primary px-6 py-2 font-display text-base sm:text-lg font-extrabold cursor-pointer"
          >
            ENTENDIDO
          </button>
        </div>
      </div>
    </div>
  );
};
