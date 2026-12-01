/**
 * Ventana modal con la guía de controles táctiles en formato horizontal y teclado/ratón.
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="controls-title"
    >
      <div className="engine-panel max-w-2xl w-full p-5 sm:p-6">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h2 id="controls-title" className="font-display text-2xl font-extrabold text-slate-100">
            CONTROLES DE COMBATE
          </h2>
          <button
            type="button"
            aria-label="Cerrar controles"
            onClick={() => {
              soundEngine.playUiClick(false);
              onClose();
            }}
            className="engine-btn p-2 text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mt-4 text-sm">
          <div>
            <div className="text-xs font-bold text-amber-400 uppercase tracking-wider mb-2">
              Táctil Horizontal (Móvil / Tablet)
            </div>
            <ul className="space-y-2 text-slate-300 text-xs leading-relaxed">
              <li>
                <strong className="text-slate-100">Joystick Izquierdo:</strong> Desliza para caminar; empuja al límite superior para esprintar.
              </li>
              <li>
                <strong className="text-slate-100">Zona Derecha:</strong> Desliza en cualquier zona libre para apuntar suavemente.
              </li>
              <li>
                <strong className="text-slate-100">Botón Disparar:</strong> Mantén pulsado para ráfaga continua y desliza el pulgar para seguir objetivos.
              </li>
              <li>
                <strong className="text-slate-100">Botones Tácticos:</strong> Apuntar (ADS), Recargar, Saltar y cambio rápido AK-47 / Glock 18.
              </li>
            </ul>
          </div>

          <div>
            <div className="text-xs font-bold text-sky-400 uppercase tracking-wider mb-2">
              Teclado y Ratón (Escritorio)
            </div>
            <div className="space-y-1.5 text-xs text-slate-300 font-mono-tabular">
              <div className="flex justify-between border-b border-white/5 pb-1">
                <span>Movimiento</span>
                <span className="text-slate-100">W A S D / Flechas</span>
              </div>
              <div className="flex justify-between border-b border-white/5 pb-1">
                <span>Disparar / Apuntar (ADS)</span>
                <span className="text-slate-100">Clic Izq / Clic Der</span>
              </div>
              <div className="flex justify-between border-b border-white/5 pb-1">
                <span>Recargar</span>
                <span className="text-slate-100">Tecla R</span>
              </div>
              <div className="flex justify-between border-b border-white/5 pb-1">
                <span>Cambiar Arma</span>
                <span className="text-slate-100">1 / 2 / Q</span>
              </div>
              <div className="flex justify-between border-b border-white/5 pb-1">
                <span>Saltar / Esprintar</span>
                <span className="text-slate-100">Espacio / Shift</span>
              </div>
              <div className="flex justify-between">
                <span>Pausar Partida</span>
                <span className="text-slate-100">Esc / P</span>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick(true);
              onClose();
            }}
            className="engine-btn-primary px-6 py-2.5 font-display text-lg font-extrabold cursor-pointer"
          >
            ENTENDIDO
          </button>
        </div>
      </div>
    </div>
  );
};
