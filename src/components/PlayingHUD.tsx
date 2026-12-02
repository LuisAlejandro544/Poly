/**
 * HUD táctico de combate en primera persona optimizado para móvil horizontal.
 * Mantiene >85% del visor central despejado y organiza:
 * - Radar/Minimapa real con coberturas y posiciones de bots en la esquina superior izquierda.
 * - Marcador de equipos Aliados vs Hostiles y reloj de partida arriba al centro.
 * - Franja compacta inferior central de Salud y Arma/Munición cuando los controles táctiles
 *   están activos, dejando libres ambas esquinas inferiores para los pulgares.
 * - Mira dinámica central, marcador de impacto (hitmarker) y anillo de recarga.
 */

import React, { useEffect, useState } from 'react';
import { Pause, RotateCcw, Smartphone, Volume2, VolumeX } from 'lucide-react';
import type { HudSnapshot, VirtualInputState } from '../game/types';
import { formatMatchClock } from '../game/rules';
import type { WeaponId } from '../lua/luaRuntime';
import collidersData from '../game/metropolitanoColliders.json';
import { TouchControls } from './TouchControls';
import { soundEngine } from '../audio/soundEngine';

const StaticMinimapGeometry = React.memo(() => (
  <>
    {collidersData.map((c, idx) => (
      <rect
        key={idx}
        x={c.minX}
        y={c.minZ}
        width={Math.max(0.6, c.maxX - c.minX)}
        height={Math.max(0.6, c.maxZ - c.minZ)}
        fill={c.tag === 'building' ? '#475569' : '#334155'}
      />
    ))}
  </>
));

interface PlayingHUDProps {
  hud: HudSnapshot;
  showTouchControls: boolean;
  onToggleTouchControls: () => void;
  onPause: () => void;
  onRestart: () => void;
  onVirtualInput: (patch: Partial<VirtualInputState>) => void;
  onLookDelta: (dx: number, dy: number) => void;
}

export const PlayingHUD: React.FC<PlayingHUDProps> = ({
  hud,
  showTouchControls,
  onToggleTouchControls,
  onPause,
  onRestart,
  onVirtualInput,
  onLookDelta,
}) => {
  const [muted, setMuted] = useState(soundEngine.isMuted());
  const [ghostHp, setGhostHp] = useState(hud.hp);

  // Barra fantasma retardada al recibir daño
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setGhostHp(hud.hp);
    }, 360);
    return () => window.clearTimeout(timer);
  }, [hud.hp]);

  const activeAmmo = hud.weapons[hud.activeWeapon];
  const gapPx = Math.round(5 + hud.crosshairSpread * 420);

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Viñeta roja periférica al recibir impacto o poca vida */}
      {(hud.damageFlash > 0.05 || hud.hp < 30) && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: `inset 0 0 90px rgba(220, 38, 38, ${Math.min(
              0.7,
              hud.damageFlash * 0.55 + (hud.hp < 30 ? 0.3 : 0)
            )})`,
          }}
        />
      )}

      {/* Esquina Superior Izquierda: Radar Minimapa real de Metropolitano */}
      <div className="absolute top-3 left-3 sm:top-4 sm:left-4 engine-panel-tight p-1.5 hidden sm:block">
        <svg viewBox="-38 -38 76 76" className="w-22 h-22 sm:w-26 sm:h-26 bg-slate-950/90">
          <StaticMinimapGeometry />
          {hud.blips.map(
            (b, i) =>
              b.alive && (
                <circle
                  key={i}
                  cx={b.x}
                  cy={b.z}
                  r={1.7}
                  fill={b.team === 'ally' ? '#38bdf8' : '#ef4444'}
                />
              )
          )}
          {/* Jugador y dirección de mirada */}
          <g
            transform={`translate(${hud.playerX}, ${hud.playerZ}) rotate(${
              (-hud.playerYaw * 180) / Math.PI
            })`}
          >
            <polygon points="0,-3.2 2.2,2.2 -2.2,2.2" fill="#fbbf24" />
          </g>
        </svg>
      </div>

      {/* Centro Superior: Marcador de Escuadrones */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 engine-panel-tight px-4 py-1.5 flex items-center gap-4">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-bold text-sky-400 uppercase tracking-wider">Aliados</span>
          <span className="font-mono-tabular text-xl font-extrabold text-slate-100">
            {String(hud.alliedScore).padStart(2, '0')}
          </span>
        </div>

        <div className="text-center border-x border-white/10 px-3">
          <div className="font-mono-tabular text-sm font-bold text-amber-400 leading-none">
            {formatMatchClock(hud.matchTime)}
          </div>
          <div className="text-[10px] text-slate-400 font-mono-tabular mt-0.5">
            META {hud.targetScore}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono-tabular text-xl font-extrabold text-slate-100">
            {String(hud.hostileScore).padStart(2, '0')}
          </span>
          <span className="text-[11px] font-bold text-red-400 uppercase tracking-wider">Hostiles</span>
        </div>
      </div>

      {/* Esquina Superior Derecha: Utilidades y Registro de Bajas */}
      <div className="absolute top-3 right-3 sm:top-4 sm:right-4 flex flex-col items-end gap-2">
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Alternar controles táctiles"
            onClick={(e) => {
              e.currentTarget.blur();
              soundEngine.playUiClick(false);
              onToggleTouchControls();
            }}
            className={`w-10 h-10 flex items-center justify-center cursor-pointer ${
              showTouchControls ? 'engine-btn-primary' : 'engine-btn text-slate-200'
            }`}
          >
            <Smartphone className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
            onClick={(e) => {
              e.currentTarget.blur();
              const next = !muted;
              soundEngine.setMuted(next);
              setMuted(next);
            }}
            className="engine-btn w-10 h-10 flex items-center justify-center text-slate-200 cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Reiniciar partida"
            onClick={(e) => {
              e.currentTarget.blur();
              soundEngine.playUiClick(false);
              onRestart();
            }}
            className="engine-btn w-10 h-10 flex items-center justify-center text-slate-200 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Pausar partida"
            onClick={(e) => {
              e.currentTarget.blur();
              soundEngine.playUiClick(false);
              onPause();
            }}
            className="engine-btn w-10 h-10 flex items-center justify-center text-amber-400 cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>

        {/* Feed de bajas */}
        <div className="hidden sm:flex flex-col items-end gap-1 mt-0.5">
          {hud.killFeed.map((item) => (
            <div
              key={item.id}
              className="engine-panel-tight px-2.5 py-1 text-[11px] flex items-center gap-1.5"
            >
              <span className={item.killerTeam === 'ally' ? 'text-sky-400 font-bold' : 'text-red-400 font-bold'}>
                {item.killer}
              </span>
              <span className="text-slate-400">
                [{item.weapon}
                {item.headshot ? ' · CABEZA' : ''}]
              </span>
              <span className="text-slate-200 font-semibold">{item.victim}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Centro Exacto (0,0): Mira Táctica, Hitmarker y Progreso de Recarga */}
      {hud.alive && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
          {!hud.ads && (
            <div className="relative w-1 h-1">
              <div className="w-1 h-1 bg-amber-300/90 rounded-full -translate-x-1/2 -translate-y-1/2" />
              <div
                className="absolute left-1/2 -translate-x-1/2 w-[2px] h-2.5 bg-white/90"
                style={{ bottom: `${gapPx}px` }}
              />
              <div
                className="absolute left-1/2 -translate-x-1/2 w-[2px] h-2.5 bg-white/90"
                style={{ top: `${gapPx}px` }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 h-[2px] w-2.5 bg-white/90"
                style={{ right: `${gapPx}px` }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 h-[2px] w-2.5 bg-white/90"
                style={{ left: `${gapPx}px` }}
              />
            </div>
          )}

          {/* Hitmarker en X al impactar un bot */}
          {hud.hitmarkerKind !== 'none' && (
            <svg
              viewBox="0 0 32 32"
              className="w-8 h-8 -translate-x-1/2 -translate-y-1/2 absolute left-0 top-0"
              aria-hidden="true"
            >
              <g
                stroke={hud.hitmarkerKind === 'head' ? '#fbbf24' : '#ffffff'}
                strokeWidth="2.2"
                strokeLinecap="round"
              >
                <line x1="6" y1="6" x2="12" y2="12" />
                <line x1="26" y1="6" x2="20" y2="12" />
                <line x1="6" y1="26" x2="12" y2="20" />
                <line x1="26" y1="26" x2="20" y2="20" />
              </g>
            </svg>
          )}

          {/* Indicador circular de recarga */}
          {hud.reloading && (
            <div className="absolute left-0 top-7 -translate-x-1/2 flex flex-col items-center">
              <svg viewBox="0 0 36 36" className="w-8 h-8 -rotate-90">
                <circle cx="18" cy="18" r="14" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="3" />
                <circle
                  cx="18"
                  cy="18"
                  r="14"
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth="3"
                  strokeDasharray={88}
                  strokeDashoffset={88 * (1 - hud.reloadProgress)}
                />
              </svg>
              <span className="text-[10px] font-bold text-amber-300 tracking-wider mt-0.5">
                RECARGANDO
              </span>
            </div>
          )}
        </div>
      )}

      {/* Aviso de reaparición si el jugador cae */}
      {!hud.alive && (
        <div className="fixed inset-0 flex items-center justify-center p-4 bg-black/45">
          <div className="engine-panel px-6 py-4 text-center">
            <div className="text-xs text-red-400 font-bold uppercase tracking-wider">
              Agente Abatido
            </div>
            <div className="font-display text-3xl font-extrabold text-slate-100 mt-1">
              Reapareciendo en{' '}
              <span className="font-mono-tabular text-amber-400">
                {hud.respawnRemaining.toFixed(1)}s
              </span>
            </div>
          </div>
        </div>
      )}

      {showTouchControls ? (
        /* En móvil táctil: Salud y Munición agrupadas abajo al centro para liberar ambas esquinas */
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-stretch gap-2">
          <div className="engine-panel-tight px-3 py-1.5 w-36 sm:w-40 flex flex-col justify-center">
            <div className="flex items-baseline justify-between">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Salud</span>
              <span
                className={`font-mono-tabular text-xl font-extrabold leading-none ${
                  hud.hp <= 30 ? 'text-red-400' : 'text-slate-100'
                }`}
              >
                {hud.hp}
              </span>
            </div>
            <div className="relative h-1.5 bg-slate-800 mt-1.5 overflow-hidden">
              <div
                className="absolute inset-y-0 left-0 bg-amber-300/60 transition-all duration-300"
                style={{ width: `${Math.max(0, Math.min(100, ghostHp))}%` }}
              />
              <div
                className={`absolute inset-y-0 left-0 ${hud.hp <= 30 ? 'bg-red-500' : 'bg-emerald-400'}`}
                style={{ width: `${Math.max(0, Math.min(100, hud.hp))}%` }}
              />
            </div>
          </div>

          <div className="engine-panel-tight px-3 py-1.5 text-right min-w-[132px] flex flex-col justify-center">
            <div className="text-[10px] font-bold text-amber-400 uppercase tracking-wider leading-none">
              {hud.activeWeapon === 'ak47' ? 'AK-47 · 7.62mm' : 'GLOCK 18 · 9mm'}
            </div>
            <div className="font-mono-tabular leading-none mt-1">
              <span
                className={`text-xl font-extrabold ${
                  activeAmmo.mag <= 5 ? 'text-red-400' : 'text-slate-100'
                }`}
              >
                {String(activeAmmo.mag).padStart(2, '0')}
              </span>
              <span className="text-xs text-slate-400 ml-1">/ {activeAmmo.reserve}</span>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Sin controles táctiles: Salud abajo izquierda y Arma abajo derecha (sin pistas de teclado) */}
          <div className="absolute bottom-3 left-3 sm:bottom-4 sm:left-4 engine-panel-tight px-4 py-2.5 w-48 sm:w-56">
            <div className="flex items-baseline justify-between">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Salud</span>
              <span
                className={`font-mono-tabular text-2xl font-extrabold leading-none ${
                  hud.hp <= 30 ? 'text-red-400' : 'text-slate-100'
                }`}
              >
                {hud.hp}
              </span>
            </div>
            <div className="relative h-2 bg-slate-800 mt-1.5 overflow-hidden">
              <div
                className="absolute inset-y-0 left-0 bg-amber-300/60 transition-all duration-300"
                style={{ width: `${Math.max(0, Math.min(100, ghostHp))}%` }}
              />
              <div
                className={`absolute inset-y-0 left-0 ${hud.hp <= 30 ? 'bg-red-500' : 'bg-emerald-400'}`}
                style={{ width: `${Math.max(0, Math.min(100, hud.hp))}%` }}
              />
            </div>
          </div>

          <div className="absolute bottom-3 right-3 sm:bottom-4 sm:right-4 flex flex-col items-end gap-1.5">
            <div className="pointer-events-auto flex items-center gap-1.5">
              {(['ak47', 'glock18'] as WeaponId[]).map((id) => {
                const active = hud.activeWeapon === id;
                return (
                  <button
                    key={id}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onVirtualInput({ switchWeaponQueued: id });
                    }}
                    className={`px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                      active ? 'engine-btn-primary' : 'engine-btn text-slate-300'
                    }`}
                  >
                    {id === 'ak47' ? 'AK-47' : 'GLOCK 18'}
                  </button>
                );
              })}
            </div>

            <div className="engine-panel-tight px-3.5 py-2 text-right min-w-[148px] sm:min-w-[164px]">
              <div className="text-[10px] sm:text-[11px] font-bold text-amber-400 uppercase tracking-wider">
                {hud.activeWeapon === 'ak47' ? 'AK-47 · 7.62mm' : 'GLOCK 18 · 9mm'}
              </div>
              <div className="font-mono-tabular leading-none mt-1">
                <span
                  className={`text-2xl sm:text-3xl font-extrabold ${
                    activeAmmo.mag <= 5 ? 'text-red-400' : 'text-slate-100'
                  }`}
                >
                  {String(activeAmmo.mag).padStart(2, '0')}
                </span>
                <span className="text-xs sm:text-sm text-slate-400 ml-1.5">/ {activeAmmo.reserve}</span>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Controles táctiles horizontales */}
      {showTouchControls && (
        <TouchControls
          activeWeapon={hud.activeWeapon}
          adsActive={hud.ads}
          onVirtualInput={onVirtualInput}
          onLookDelta={onLookDelta}
        />
      )}
    </div>
  );
};
