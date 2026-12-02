/**
 * Control deslizante reutilizable para la pantalla de ajustes del motor.
 * Muestra etiqueta, valor formateado en fuente tabular y rango continuo.
 */

import React from 'react';

interface RangeControlProps {
  label: string;
  valueDisplay: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (val: number) => void;
}

export const RangeControl: React.FC<RangeControlProps> = ({
  label,
  valueDisplay,
  min,
  max,
  step,
  value,
  onChange,
}) => (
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
