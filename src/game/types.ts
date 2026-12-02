/**
 * Tipos centrales del motor de juego y estados de interfaz.
 */

import type { WeaponId } from '../lua/luaRuntime';

export type ScreenState =
  | 'title'
  | 'match-setup'
  | 'armory'
  | 'settings'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'gameover';

export type TouchMode = 'auto' | 'always' | 'off';
export type GraphicsQuality = 'low' | 'medium' | 'high';
export type FpsLimit = 30 | 60;
export type BotDifficulty = 'recruit' | 'tactical' | 'veteran' | 'elite';
export type PlayerStance = 'stand' | 'crouch' | 'prone';
export type GameMode = 'skirmish' | 'conquest64';
export type ConquestFaction = 'defender' | 'invader';
export type SectorId = 'E' | 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2' | 'D1' | 'D2';
export type SectorOwner = 'defender' | 'invader' | 'neutral';

export interface SectorState {
  id: SectorId;
  label: string;
  subtitle: string;
  x: number;
  z: number;
  radius: number;
  owner: SectorOwner;
  /** -1 = dominio total defensor, +1 = dominio total invasor. */
  captureProgress: number;
  lockedUncapturable: boolean;
  isFinalStronghold: boolean;
  canPlayerSpawn: boolean;
  /** Coordenadas proyectadas en pantalla (0..1) durante el mapa táctico superior. */
  screenX?: number;
  screenY?: number;
}

export interface ColliderBox {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  tag: string;
}

export interface WalkableSurface {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Altura base del plano (o inicio de rampa). */
  yStart: number;
  /** Altura final de rampa (igual a yStart para plataformas planas). */
  yEnd: number;
  /** Eje de inclinación de rampa o 'flat' para superficies horizontales. */
  slopeAxis: 'flat' | 'x' | 'z';
  /** Espesor inferior para evitar traspasar techos desde abajo. */
  thickness?: number;
  tag: string;
}

export interface GameSettings {
  gameMode: GameMode;
  conquestPrimaryWeapon: WeaponId;
  sensitivity: number;
  fov: number;
  alliesCount: number;
  hostilesCount: number;
  botDifficulty: BotDifficulty;
  /** Compatibilidad de migración con ajustes previos. */
  botsPerTeam?: number;
  targetScore: number;
  volume: number;
  touchMode: TouchMode;
  graphicsQuality: GraphicsQuality;
  fpsLimit: FpsLimit;
}

export interface WeaponAmmoState {
  mag: number;
  reserve: number;
}

export interface WeaponHudMeta {
  name: string;
  category: string;
  adsFov: number;
  slot: number;
}

export interface KillFeedItem {
  id: number;
  killer: string;
  victim: string;
  weapon: string;
  killerTeam: 'ally' | 'hostile';
  headshot: boolean;
  timestamp: number;
}

export interface MinimapBlip {
  x: number;
  z: number;
  team: 'ally' | 'hostile';
  alive: boolean;
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnRemaining: number;
  activeWeapon: WeaponId;
  weaponOrder: WeaponId[];
  weaponMeta: Record<WeaponId, WeaponHudMeta>;
  weapons: Record<WeaponId, WeaponAmmoState>;
  switchingWeapon: boolean;
  stance: PlayerStance;
  reloading: boolean;
  reloadProgress: number;
  ads: boolean;
  crosshairSpread: number;
  hitmarkerKind: 'none' | 'body' | 'head';
  damageFlash: number;
  alliedScore: number;
  hostileScore: number;
  targetScore: number;
  matchTime: number;
  kills: number;
  deaths: number;
  headshots: number;
  shotsFired: number;
  shotsHit: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  blips: MinimapBlip[];
  killFeed: KillFeedItem[];
  pointerLocked: boolean;
  winnerTeam: 'ally' | 'hostile' | null;
  matchRating: number;
  gameMode: GameMode;
  playerFaction: ConquestFaction | null;
  prepRemaining: number;
  awaitingSpawnSelect: boolean;
  selectedSpawnSector: SectorId | null;
  sectors: SectorState[];
  alliedTickets: number;
  hostileTickets: number;
  allyAliveCount: number;
  hostileAliveCount: number;
  allyTeamSize: number;
  hostileTeamSize: number;
  minimapHalfExtentX: number;
  minimapHalfExtentZ: number;
}

export interface LoadProgressState {
  percent: number;
  stageLabel: string;
  detailLabel: string;
}

export interface VirtualInputState {
  moveX: number; // -1 izquierda, +1 derecha
  moveY: number; // -1 atrás, +1 adelante
  sprint: boolean;
  jumpQueued: boolean;
  firing: boolean;
  ads: boolean;
  reloadQueued: boolean;
  switchWeaponQueued: WeaponId | null;
  crouchToggleQueued?: boolean;
  proneToggleQueued?: boolean;
  stanceRequested?: PlayerStance | null;
}
