/**
 * Pantalla dedicada de Armería 3D.
 * Permite inspeccionar los modelos .glb de Blender (AK-47 y Glock 18),
 * revisar sus estadísticas cargadas desde Lua 5.4 y probar el disparo
 * (fogonazo, casquillo físico y retroceso) y la animación de recarga en vivo.
 */

import React from 'react';
import { ArrowLeft, Flame, RotateCw } from 'lucide-react';
import type { WeaponId, WeaponSpec } from '../lua/luaRuntime';
import { soundEngine } from '../audio/soundEngine';

interface ArmoryScreenProps {
  selectedWeapon: WeaponId;
  weapons: Record<WeaponId, WeaponSpec>;
  onSelectWeapon: (id: WeaponId) => void;
  onTestFire: () => void;
  onTestReload: () => void;
  onBack: () => void;
}

export const ArmoryScreen: React.FC<ArmoryScreenProps> = ({
  selectedWeapon,
  weapons,
  onSelectWeapon,
  onTestFire,
  onTestReload,
  onBack,
}) => {
  const spec = weapons[selectedWeapon];

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 sm:p-6">
      {/* Barra superior */}
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => {
            soundEngine.playUiClick(false);
            onBack();
          }}
          className="engine-btn pointer-events-auto px-4 py-2.5 flex items-center gap-2 text-sm font-bold text-slate-100 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 text-amber-400" />
          <span>VOLVER AL MENÚ</span>
        </button>

        <div className="engine-panel-tight px-4 py-2 text-right">
          <div className="font-display text-xl font-bold text-slate-100 leading-none">
            ARMERÍA TÁCTICA 3D
          </div>
          <div className="text-xs text-slate-400 mt-0.5">
            Arrastra sobre el visor para rotar el modelo Blender
          </div>
        </div>
      </div>

      {/* Selector izquierdo y panel de especificaciones derecho (centro libre para el modelo 3D) */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 my-auto">
        <div className="pointer-events-auto flex sm:flex-col gap-2.5 w-full sm:w-56">
          {(['ak47', 'glock18'] as WeaponId[]).map((id) => {
            const w = weapons[id];
            const active = selectedWeapon === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectWeapon(id)}
                className={`flex-1 sm:flex-none text-left px-4 py-3 cursor-pointer ${
                  active ? 'engine-btn-primary' : 'engine-btn text-slate-100'
                }`}
              >
                <div className="font-display text-xl font-extrabold leading-none">{w.name}</div>
                <div className={`text-xs mt-1 ${active ? 'text-slate-900 font-semibold' : 'text-slate-400'}`}>
                  {w.category}
                </div>
              </button>
            );
          })}
        </div>

        <div className="engine-panel pointer-events-auto p-4 sm:p-5 w-full sm:w-72">
          <div className="font-display text-2xl font-extrabold text-amber-400 leading-none">
            {spec.name}
          </div>
          <div className="text-xs text-slate-300 mt-1">{spec.category}</div>

          <div className="mt-4 space-y-2.5 text-sm">
            <StatRow label="Daño Base" value={`${spec.damage} HP`} pct={(spec.damage / 45) * 100} />
            <StatRow label="Cadencia" value={`${spec.rpm} RPM`} pct={(spec.rpm / 1100) * 100} />
            <StatRow label="Cargador" value={`${spec.magSize} / ${spec.reserveMax}`} pct={(spec.magSize / 35) * 100} />
            <StatRow label="Recarga" value={`${spec.reloadDuration.toFixed(2)} s`} pct={100 - (spec.reloadDuration / 3.0) * 100} />
            <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs">
              <span className="text-slate-400">DPS Evaluado en Lua</span>
              <span className="font-mono-tabular font-bold text-amber-300">{spec.dps} DPS</span>
            </div>
          </div>
        </div>
      </div>

      {/* Botones inferiores de prueba de animación */}
      <div className="flex items-center justify-center gap-3 pointer-events-auto">
        <button
          type="button"
          onClick={onTestFire}
          className="engine-btn-primary px-5 py-3 flex items-center gap-2 font-display text-lg font-extrabold cursor-pointer"
        >
          <Flame className="w-5 h-5" />
          <span>PROBAR DISPARO</span>
        </button>

        <button
          type="button"
          onClick={onTestReload}
          className="engine-btn px-5 py-3 flex items-center gap-2 font-display text-lg font-bold text-slate-100 cursor-pointer"
        >
          <RotateCw className="w-5 h-5 text-sky-400" />
          <span>PROBAR RECARGA</span>
        </button>
      </div>
    </div>
  );
};

const StatRow: React.FC<{ label: string; value: string; pct: number }> = ({ label, value, pct }) => (
  <div>
    <div className="flex items-center justify-between text-xs mb-1">
      <span className="text-slate-400">{label}</span>
      <span className="font-mono-tabular font-semibold text-slate-100">{value}</span>
    </div>
    <div className="h-1.5 bg-slate-800 overflow-hidden">
      <div
        className="h-full bg-amber-500"
        style={{ width: `${Math.max(8, Math.min(100, pct))}%` }}
      />
    </div>
  </div>
);
