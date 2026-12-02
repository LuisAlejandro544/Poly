/**
 * Pantalla dedicada de Armería 3D.
 * Renderiza dinámicamente todo el arsenal declarado en `weapons.lua` (AK-47, MP40,
 * AWM .338, Glock 18 y futuras armas extensibles), mostrando sus estadísticas Lua
 * y permitiendo probar disparo y recarga en tiempo real.
 */

import React from 'react';
import { ArrowLeft, Flame, RotateCw } from 'lucide-react';
import { sortWeaponOrder, type WeaponId, type WeaponSpec } from '../lua/luaRuntime';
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
  const orderedIds = sortWeaponOrder(weapons);
  const spec = weapons[selectedWeapon] ?? weapons[orderedIds[0]];
  const maxDamage = Math.max(95, ...orderedIds.map((id) => weapons[id]?.damage ?? 0));
  const maxRpm = Math.max(1000, ...orderedIds.map((id) => weapons[id]?.rpm ?? 0));
  const maxMag = Math.max(35, ...orderedIds.map((id) => weapons[id]?.magSize ?? 0));

  if (!spec) return null;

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
            Arrastra sobre el visor para rotar el modelo 3D · {orderedIds.length} armas cargadas
          </div>
        </div>
      </div>

      {/* Selector izquierdo extensible y panel de especificaciones derecho */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 my-auto">
        <div className="pointer-events-auto grid grid-cols-2 sm:flex sm:flex-col gap-2 w-full sm:w-60 max-h-[56vh] overflow-y-auto pr-0.5">
          {orderedIds.map((id, idx) => {
            const w = weapons[id];
            const active = spec.id === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectWeapon(id)}
                className={`text-left px-3.5 py-2.5 cursor-pointer ${
                  active ? 'engine-btn-primary' : 'engine-btn text-slate-100'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-lg font-extrabold leading-none">{w.name}</span>
                  <span className={`font-mono-tabular text-[10px] ${active ? 'text-slate-900 font-bold' : 'text-amber-400/80'}`}>
                    #{idx + 1}
                  </span>
                </div>
                <div className={`text-[11px] mt-1 truncate ${active ? 'text-slate-900 font-semibold' : 'text-slate-400'}`}>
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
            <StatRow label="Daño Base" value={`${spec.damage} HP`} pct={(spec.damage / maxDamage) * 100} />
            <StatRow label="Cadencia" value={`${spec.rpm} RPM`} pct={(spec.rpm / maxRpm) * 100} />
            <StatRow label="Cargador" value={`${spec.magSize} / ${spec.reserveMax}`} pct={(spec.magSize / maxMag) * 100} />
            <StatRow label="Recarga" value={`${spec.reloadDuration.toFixed(2)} s`} pct={100 - (spec.reloadDuration / 3.6) * 100} />
            <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs">
              <span className="text-slate-400">Modo / Óptica</span>
              <span className="font-mono-tabular font-semibold text-slate-200">
                {spec.automatic ? 'Automático' : 'Cerrojo'} · FOV {spec.adsFov}°
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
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
