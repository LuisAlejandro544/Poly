/**
 * HUD táctico de combate en primera persona optimizado para móvil horizontal y escritorio.
 * Soporta armas extensibles cargadas desde Lua (`weaponOrder` / `weaponMeta`),
 * retícula telescópica automática para rifles de francotirador (`adsFov <= 35`),
 * e indicador de postura (DE PIE · AGACHADO · ACOSTADO).
 */

import React, { useEffect, useState } from 'react';
import { Pause, RotateCcw, Smartphone, Volume2, VolumeX } from 'lucide-react';
import type { HudSnapshot, PlayerStance, SectorId, VirtualInputState } from '../game/types';
import { formatMatchClock } from '../game/rules';
import collidersData from '../game/metropolitanoColliders.json';
import trincherasCollidersData from '../game/trincherasColliders.json';
import { ConquestSpawnOverlay } from './ConquestSpawnOverlay';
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

const StaticTrincherasMinimapGeometry = React.memo(() => (
  <>
    <rect x={-130} y={88} width={260} height={54} fill="#153549" opacity={0.75} />
    <rect x={-130} y={76} width={260} height={18} fill="#705d40" opacity={0.55} />
    {trincherasCollidersData.map((c, idx) => (
      <rect
        key={idx}
        x={c.minX}
        y={c.minZ}
        width={Math.max(1.2, c.maxX - c.minX)}
        height={Math.max(1.2, c.maxZ - c.minZ)}
        fill={c.tag.startsWith('house_') ? '#786c5c' : c.tag.startsWith('bunker_') ? '#64748b' : '#3f4b3e'}
      />
    ))}
  </>
));

const STANCE_LABELS: Record<PlayerStance, string> = {
  stand: 'DE PIE',
  crouch: 'AGACHADO',
  prone: 'ACOSTADO',
};

interface PlayingHUDProps {
  hud: HudSnapshot;
  showTouchControls: boolean;
  onToggleTouchControls: () => void;
  onPause: () => void;
  onRestart: () => void;
  onSelectConquestSector?: (sectorId: SectorId) => void;
  onVirtualInput: (patch: Partial<VirtualInputState>) => void;
  onLookDelta: (dx: number, dy: number) => void;
}

export const PlayingHUD: React.FC<PlayingHUDProps> = ({
  hud,
  showTouchControls,
  onToggleTouchControls,
  onPause,
  onRestart,
  onSelectConquestSector,
  onVirtualInput,
  onLookDelta,
}) => {
  const [muted, setMuted] = useState(soundEngine.isMuted());
  const [ghostHp, setGhostHp] = useState(hud.hp);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setGhostHp(hud.hp);
    }, 360);
    return () => window.clearTimeout(timer);
  }, [hud.hp]);

  const activeAmmo = hud.weapons[hud.activeWeapon] ?? { mag: 0, reserve: 0 };
  const activeMeta = hud.weaponMeta[hud.activeWeapon];
  const weaponLabel = activeMeta
    ? `${activeMeta.name} · ${activeMeta.category.split('·').pop()?.trim() ?? ''}`
    : hud.activeWeapon.toUpperCase();
  const isConquest = hud.gameMode === 'conquest64';
  const showConquestSpawnMap =
    isConquest &&
    hud.playerFaction !== null &&
    (hud.awaitingSpawnSelect || (hud.playerFaction === 'invader' && hud.prepRemaining > 0));
  const isSniperScoped = hud.alive && !showConquestSpawnMap && hud.ads && (activeMeta?.adsFov ?? 54) <= 35;
  const gapPx = Math.round(5 + hud.crosshairSpread * 420);

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Mira telescópica 10x cuando se apunta con francotirador */}
      {isSniperScoped && (
        <div
          className="fixed inset-0 pointer-events-none flex items-center justify-center"
          style={{
            background:
              'radial-gradient(circle at center, transparent 27%, rgba(6,9,13,0.94) 31%, rgba(3,5,8,0.99) 62%)',
          }}
        >
          <svg viewBox="0 0 200 200" className="w-[62vmin] h-[62vmin]" aria-hidden="true">
            <circle cx="100" cy="100" r="92" fill="none" stroke="rgba(226,232,240,0.5)" strokeWidth="0.9" />
            <line x1="8" y1="100" x2="88" y2="100" stroke="rgba(241,245,249,0.8)" strokeWidth="0.7" />
            <line x1="112" y1="100" x2="192" y2="100" stroke="rgba(241,245,249,0.8)" strokeWidth="0.7" />
            <line x1="100" y1="8" x2="100" y2="88" stroke="rgba(241,245,249,0.8)" strokeWidth="0.7" />
            <line x1="100" y1="112" x2="100" y2="192" stroke="rgba(241,245,249,0.8)" strokeWidth="0.7" />
            <line x1="88" y1="100" x2="112" y2="100" stroke="rgba(245,158,11,0.75)" strokeWidth="0.55" />
            <line x1="100" y1="88" x2="100" y2="112" stroke="rgba(245,158,11,0.75)" strokeWidth="0.55" />
            <circle cx="100" cy="100" r="1.4" fill="#ef4444" />
            {[74, 82, 118, 126].map((p) => (
              <React.Fragment key={p}>
                <line x1={p} y1="97.5" x2={p} y2="102.5" stroke="rgba(241,245,249,0.8)" strokeWidth="0.65" />
                <line x1="97.5" y1={p} x2="102.5" y2={p} stroke="rgba(241,245,249,0.8)" strokeWidth="0.65" />
              </React.Fragment>
            ))}
          </svg>
        </div>
      )}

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

      {/* Esquina Superior Izquierda: Radar Minimapa (Metropolitano o Trincheras 64vs64) */}
      {!showConquestSpawnMap && (
        <div className="absolute top-3 left-3 sm:top-4 sm:left-4 engine-panel-tight p-1.5 hidden sm:block">
          <svg
            viewBox={isConquest ? '-128 -140 256 280' : '-38 -38 76 76'}
            className="w-24 h-24 sm:w-28 sm:h-28 bg-slate-950/90"
          >
            {isConquest ? <StaticTrincherasMinimapGeometry /> : <StaticMinimapGeometry />}
            {isConquest &&
              hud.sectors.map((sec) => (
                <g key={sec.id} transform={`translate(${sec.x}, ${sec.z})`}>
                  <circle
                    r={7}
                    fill={
                      sec.lockedUncapturable
                        ? '#0ea5e9'
                        : sec.owner === 'neutral'
                          ? '#94a3b8'
                          : sec.owner === hud.playerFaction
                            ? '#22c55e'
                            : '#ef4444'
                    }
                    opacity={0.78}
                  />
                </g>
              ))}
            {hud.blips.map(
              (b, i) =>
                b.alive && (
                  <circle
                    key={i}
                    cx={b.x}
                    cy={b.z}
                    r={isConquest ? 2.6 : 1.7}
                    fill={b.team === 'ally' ? '#38bdf8' : '#ef4444'}
                  />
                )
            )}
            <g
              transform={`translate(${hud.playerX}, ${hud.playerZ}) rotate(${
                (-hud.playerYaw * 180) / Math.PI
              }) scale(${isConquest ? 2.6 : 1})`}
            >
              <polygon points="0,-3.2 2.2,2.2 -2.2,2.2" fill="#fbbf24" />
            </g>
          </svg>
        </div>
      )}

      {/* Centro Superior: Marcador + Sectores A1..D2 & E en Conquista 64vs64 */}
      {!showConquestSpawnMap && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
          <div className="engine-panel-tight px-3.5 py-1.5 flex items-center gap-3 sm:gap-4">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-sky-400 uppercase tracking-wider">
                {isConquest ? `Aliados (${hud.allyAliveCount}/64)` : 'Aliados'}
              </span>
              <span className="font-mono-tabular text-xl font-extrabold text-slate-100">
                {String(hud.alliedScore).padStart(2, '0')}
              </span>
            </div>

            <div className="text-center border-x border-white/10 px-3">
              <div className="font-mono-tabular text-sm font-bold text-amber-400 leading-none">
                {formatMatchClock(hud.matchTime)}
              </div>
              <div className="text-[10px] text-slate-400 font-mono-tabular mt-0.5">
                {isConquest ? `META ${hud.targetScore} · 64v64` : `META ${hud.targetScore}`}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-mono-tabular text-xl font-extrabold text-slate-100">
                {String(hud.hostileScore).padStart(2, '0')}
              </span>
              <span className="text-[11px] font-bold text-red-400 uppercase tracking-wider">
                {isConquest ? `Hostiles (${hud.hostileAliveCount}/64)` : 'Hostiles'}
              </span>
            </div>
          </div>

          {isConquest && hud.sectors.length > 0 && (
            <div className="engine-panel-tight px-2.5 py-1 flex items-center gap-1">
              {hud.sectors.map((sec) => {
                const ally = sec.owner === hud.playerFaction;
                const neutral = sec.owner === 'neutral';
                const badgeClass = sec.lockedUncapturable
                  ? 'border-sky-400 text-sky-300 bg-sky-950/70'
                  : neutral
                    ? 'border-slate-500 text-slate-200 bg-slate-800/80'
                    : ally
                      ? 'border-emerald-400 text-emerald-300 bg-emerald-950/70'
                      : 'border-red-500 text-red-300 bg-red-950/70';
                return (
                  <span
                    key={sec.id}
                    className={`px-1.5 py-0.5 text-[10px] font-mono-tabular font-bold border ${badgeClass}`}
                  >
                    {sec.id}
                  </span>
                );
              })}
            </div>
          )}

          {isConquest && hud.playerFaction === 'defender' && hud.prepRemaining > 0 && (
            <div className="engine-panel-tight px-3 py-1 border border-amber-400/60 text-amber-300 text-[11px] font-bold uppercase tracking-wider">
              Prepara defensas · Lanchas Higgins desembarcan en {hud.prepRemaining.toFixed(1)}s
            </div>
          )}
        </div>
      )}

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
      {hud.alive && !showConquestSpawnMap && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
          {!hud.ads && !hud.switchingWeapon && (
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

      {/* Vista Cenital de Selección de Despliegue en Conquista 64vs64 */}
      {showConquestSpawnMap && hud.playerFaction && (
        <ConquestSpawnOverlay
          faction={hud.playerFaction}
          prepRemaining={hud.prepRemaining}
          respawnRemaining={hud.respawnRemaining}
          sectors={hud.sectors}
          alliedTickets={hud.alliedTickets}
          hostileTickets={hud.hostileTickets}
          targetScore={hud.targetScore}
          onSelectSector={(sectorId) => onSelectConquestSector?.(sectorId)}
        />
      )}

      {/* Aviso de reaparición estándar en Metropolitano */}
      {!hud.alive && !showConquestSpawnMap && (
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

      {!showConquestSpawnMap && (showTouchControls ? (
        /* En móvil táctil: Salud, Postura y Munición agrupadas abajo al centro */
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-stretch gap-2">
          <div className="engine-panel-tight px-3 py-1.5 w-36 sm:w-44 flex flex-col justify-center">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                {STANCE_LABELS[hud.stance]}
              </span>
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

          <div className="engine-panel-tight px-3 py-1.5 text-right min-w-[144px] flex flex-col justify-center">
            <div className="text-[10px] font-bold text-amber-400 uppercase tracking-wider leading-none truncate max-w-[160px]">
              {weaponLabel}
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
          <div className="absolute bottom-3 left-3 sm:bottom-4 sm:left-4 engine-panel-tight px-4 py-2.5 w-52 sm:w-60">
            <div className="flex items-baseline justify-between">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Salud · <span className="text-amber-400">{STANCE_LABELS[hud.stance]}</span>
              </span>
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
            <div className="pointer-events-auto flex flex-wrap justify-end items-center gap-1.5">
              {hud.weaponOrder.map((id) => {
                const active = hud.activeWeapon === id;
                const label = hud.weaponMeta[id]?.name ?? id.toUpperCase();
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
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="engine-panel-tight px-3.5 py-2 text-right min-w-[164px] sm:min-w-[184px]">
              <div className="text-[10px] sm:text-[11px] font-bold text-amber-400 uppercase tracking-wider">
                {weaponLabel}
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
      ))}

      {!showConquestSpawnMap && showTouchControls && (
        <TouchControls
          activeWeapon={hud.activeWeapon}
          weaponOrder={hud.weaponOrder}
          weaponMeta={hud.weaponMeta}
          stance={hud.stance}
          adsActive={hud.ads}
          onVirtualInput={onVirtualInput}
          onLookDelta={onLookDelta}
        />
      )}
    </div>
  );
};
