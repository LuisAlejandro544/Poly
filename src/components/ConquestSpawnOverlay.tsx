/**
 * Superposición táctica cenital ("Vista hacia arriba del mapa") para Guerra de Trincheras 64vs64.
 * Se muestra sobre la cámara aérea 3D en vivo cuando:
 * - El jugador toca bando Invasor durante los 10s iniciales a bordo de las lanchas Higgins (E).
 * - El jugador cae en combate y elige en qué sector aliado reaparecer (A1..D2 o E si es invasor).
 */

import React from 'react';
import { Anchor, Crosshair, Flag, Shield } from 'lucide-react';
import type { ConquestFaction, SectorId, SectorState } from '../game/types';

interface ConquestSpawnOverlayProps {
  faction: ConquestFaction;
  prepRemaining: number;
  respawnRemaining: number;
  sectors: SectorState[];
  alliedTickets: number;
  hostileTickets: number;
  targetScore: number;
  onSelectSector: (sectorId: SectorId) => void;
}

export const ConquestSpawnOverlay: React.FC<ConquestSpawnOverlayProps> = ({
  faction,
  prepRemaining,
  respawnRemaining,
  sectors,
  alliedTickets,
  hostileTickets,
  targetScore,
  onSelectSector,
}) => {
  const isInvader = faction === 'invader';
  const waitRemaining = Math.max(isInvader ? prepRemaining : 0, respawnRemaining);
  const readyToDeploy = waitRemaining <= 0.05;
  const availableSectors = sectors.filter((s) => s.canPlayerSpawn);

  return (
    <div className="fixed inset-0 z-20 pointer-events-auto flex flex-col justify-between p-3 sm:p-5 bg-slate-950/25">
      {/* Cabecera superior con bando asignado y cuenta regresiva */}
      <div className="max-w-4xl w-full mx-auto engine-panel px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {isInvader ? (
            <Anchor className="w-5 h-5 text-sky-400 shrink-0" />
          ) : (
            <Shield className="w-5 h-5 text-amber-400 shrink-0" />
          )}
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-amber-400">
              Vista Táctica Cenital · Guerra de Trincheras 64 vs 64
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-100 leading-none">
              {isInvader ? 'BANDO INVASOR · LANCHAS HIGGINS' : 'BANDO DEFENSOR · TRINCHERAS Y ALDEA'}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-4 font-mono-tabular text-xs">
          <div className="text-sky-400 font-bold">
            ALIADOS: {alliedTickets}/{targetScore}
          </div>
          <div className="text-red-400 font-bold">
            HOSTILES: {hostileTickets}/{targetScore}
          </div>
          <div className="px-2.5 py-1 bg-slate-900 border border-amber-500/40 text-amber-300 font-bold">
            {readyToDeploy
              ? 'SELECCIONA SECTOR'
              : isInvader && prepRemaining > 0
                ? `DESEMBARCO EN ${prepRemaining.toFixed(1)}s`
                : `REAPARICIÓN EN ${respawnRemaining.toFixed(1)}s`}
          </div>
        </div>
      </div>

      {/* Marcadores interactivos proyectados sobre el terreno 3D real */}
      <div className="relative flex-1 w-full">
        {sectors.map((sec) => {
          if (typeof sec.screenX !== 'number' || typeof sec.screenY !== 'number') return null;
          const allyControlled = sec.owner === faction;
          const neutral = sec.owner === 'neutral';
          const canSpawnHere = readyToDeploy && sec.canPlayerSpawn;

          const borderTone = sec.lockedUncapturable
            ? 'border-sky-400 bg-sky-950/90 text-sky-200'
            : neutral
              ? 'border-slate-400 bg-slate-900/90 text-slate-200'
              : allyControlled
                ? 'border-emerald-400 bg-emerald-950/90 text-emerald-100'
                : 'border-red-500 bg-red-950/90 text-red-200';

          return (
            <button
              key={sec.id}
              type="button"
              disabled={!canSpawnHere}
              onClick={() => onSelectSector(sec.id)}
              style={{
                left: `${sec.screenX * 100}%`,
                top: `${sec.screenY * 100}%`,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 px-2.5 py-1.5 border-2 transition-transform ${borderTone} ${
                canSpawnHere
                  ? 'cursor-pointer hover:scale-110 ring-2 ring-amber-400/70 shadow-lg'
                  : 'opacity-75 cursor-not-allowed'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <Flag className="w-3.5 h-3.5 shrink-0" />
                <span className="font-display text-base font-extrabold leading-none">{sec.id}</span>
              </div>
              <div className="text-[9px] font-mono-tabular uppercase tracking-wider opacity-90 mt-0.5 whitespace-nowrap">
                {sec.lockedUncapturable
                  ? 'HQ INVASOR'
                  : sec.isFinalStronghold && !allyControlled
                    ? 'CAPTURADO'
                    : canSpawnHere
                      ? 'DESPLEGAR'
                      : sec.isFinalStronghold
                        ? 'BASTIÓN FINAL'
                        : allyControlled
                          ? 'ALIADO'
                          : neutral
                            ? 'DISPUTA'
                            : 'HOSTIL'}
              </div>
            </button>
          );
        })}
      </div>

      {/* Barra inferior táctil de selección rápida de punto */}
      <div className="max-w-4xl w-full mx-auto engine-panel px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-300 flex items-center gap-2">
          <Crosshair className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            {readyToDeploy
              ? isInvader
                ? 'Haz clic en E (Flota Higgins) o cualquier bandera capturada (A1–D2) para desplegar.'
                : 'Elige una bandera bajo control defensor. Si caen A1–C2, D1 y D2 serán tu último punto.'
              : isInvader && prepRemaining > 0
                ? 'Las rampas blindadas de las lanchas Higgins caerán al terminar la cuenta regresiva...'
                : 'Preparando refuerzos del sector...'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {availableSectors.map((sec) => (
            <button
              key={sec.id}
              type="button"
              disabled={!readyToDeploy}
              onClick={() => onSelectSector(sec.id)}
              className={`px-3 py-1.5 font-display text-sm font-extrabold tracking-wide cursor-pointer ${
                readyToDeploy ? 'engine-btn-primary' : 'engine-btn opacity-50 cursor-not-allowed text-slate-400'
              }`}
            >
              DESPLEGAR {sec.id}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
