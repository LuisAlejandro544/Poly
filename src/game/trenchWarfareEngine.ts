/**
 * Simulación táctica de Guerra de Trincheras 64 vs 64 (Captura de Banderas / Conquista):
 * - Gestiona hasta 128 combatientes (64 Defensores vs 64 Invasores) con armas diversas
 *   (AK-47, MP40, AWM .338, MG42 y Glock 18).
 * - Controla los 9 sectores: E (cuartel anfibio invasor inexpugnable en lanchas Higgins)
 *   y A1, A2, B1, B2, C1, C2, D1, D2 (D1/D2 como últimos bastiones de reaparición defensora).
 * - Fase de preparación de 10s, despliegue de rampas en las lanchas Higgins, reaparición por
 *   puntos capturados y colisiones 3D/altura sincronizadas con `trincherasLayout.ts`.
 */

import type { WeaponId, WeaponSpec } from '../lua/luaRuntime';
import type {
  BotDifficulty,
  ColliderBox,
  ConquestFaction,
  KillFeedItem,
  MinimapBlip,
  SectorId,
  SectorState,
  WalkableSurface,
} from './types';
import {
  checkConquestVictory,
  getAvailableSpawnSectors,
  getBotDifficultyProfile,
  sampleWalkableSurfaceHeight,
  stepSectorCapture,
} from './rules';
import {
  HIGGINS_LANDING_CRAFT,
  TRINCHERAS_BOUNDS,
  TRINCHERAS_COLLIDERS,
  TRINCHERAS_SECTORS,
  TRINCHERAS_SURFACES,
  sampleTrenchGroundY,
} from './trincherasLayout';

export interface ConquestBotEntity {
  index: number;
  faction: ConquestFaction;
  weaponId: WeaponId;
  alive: boolean;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  vx: number;
  vz: number;
  walkPhase: number;
  firingFlashTimer: number;
  shootCooldown: number;
  burstRemaining: number;
  respawnTimer: number;
  targetSectorIdx: number;
  targetBotIdx: number; // -2 = player, -1 = none, >=0 = bot index
  losTimer: number;
  hasLos: boolean;
  stanceOffset: number; // 0 = stand, 0.35 = crouch
  deathFall: number; // 0..1
}

export interface ConquestEventCallbacks {
  onBotShot: (
    weaponId: WeaponId,
    ox: number,
    oy: number,
    oz: number,
    tx: number,
    ty: number,
    tz: number,
    shooterFaction: ConquestFaction
  ) => void;
  onPlayerDamaged: (amount: number, sourceX: number, sourceZ: number) => void;
  onPlayerKilled: () => void;
  onKillFeed: (item: Omit<KillFeedItem, 'id' | 'timestamp'>) => void;
}

const BOT_WEAPON_POOL: readonly WeaponId[] = [
  'ak47',
  'ak47',
  'ak47',
  'mp40',
  'mp40',
  'mp40',
  'mg42',
  'mg42',
  'awm',
  'glock18',
];

const GRAVITY = 22.0;
const JUMP_VELOCITY = 7.8;
const PLAYER_RADIUS = 0.42;
const PLAYER_HEIGHT = 1.72;
const EYE_HEIGHT = 1.54;

export function raycastColliders(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  colliders: readonly ColliderBox[]
): number {
  let bestT = maxDist;
  const invDx = Math.abs(dx) > 1e-6 ? 1 / dx : 1e9;
  const invDy = Math.abs(dy) > 1e-6 ? 1 / dy : 1e9;
  const invDz = Math.abs(dz) > 1e-6 ? 1 / dz : 1e9;

  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    const tx1 = (b.minX - ox) * invDx;
    const tx2 = (b.maxX - ox) * invDx;
    const tminX = tx1 < tx2 ? tx1 : tx2;
    const tmaxX = tx1 > tx2 ? tx1 : tx2;

    const ty1 = (b.minY - oy) * invDy;
    const ty2 = (b.maxY - oy) * invDy;
    const tminY = ty1 < ty2 ? ty1 : ty2;
    const tmaxY = ty1 > ty2 ? ty1 : ty2;

    const tz1 = (b.minZ - oz) * invDz;
    const tz2 = (b.maxZ - oz) * invDz;
    const tminZ = tz1 < tz2 ? tz1 : tz2;
    const tmaxZ = tz1 > tz2 ? tz1 : tz2;

    const tEnter = Math.max(tminX, tminY, tminZ);
    const tExit = Math.min(tmaxX, tmaxY, tmaxZ);
    if (tExit >= 0 && tEnter <= tExit && tEnter > 0.05 && tEnter < bestT) {
      bestT = tEnter;
    }
  }
  return bestT;
}

export function resolveHorizontalWorldCollisions(
  x: number,
  y: number,
  z: number,
  radius: number,
  colliders: readonly ColliderBox[],
  bounds = TRINCHERAS_BOUNDS
): { x: number; z: number } {
  let rx = Math.max(bounds.minX + radius, Math.min(bounds.maxX - radius, x));
  let rz = Math.max(bounds.minZ + radius, Math.min(bounds.maxZ - radius, z));
  const rSq = radius * radius;

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      if (y + PLAYER_HEIGHT <= b.minY + 0.08 || y >= b.maxY - 0.12) continue;

      const cx = Math.max(b.minX, Math.min(b.maxX, rx));
      const cz = Math.max(b.minZ, Math.min(b.maxZ, rz));
      const dx = rx - cx;
      const dz = rz - cz;
      const distSq = dx * dx + dz * dz;
      if (distSq < rSq && distSq > 1e-7) {
        const dist = Math.sqrt(distSq);
        const push = radius - dist;
        rx += (dx / dist) * push;
        rz += (dz / dist) * push;
      } else if (distSq <= 1e-7 && rx >= b.minX && rx <= b.maxX && rz >= b.minZ && rz <= b.maxZ) {
        const dLeft = Math.abs(rx - b.minX);
        const dRight = Math.abs(b.maxX - rx);
        const dFront = Math.abs(rz - b.minZ);
        const dBack = Math.abs(b.maxZ - rz);
        const minPen = Math.min(dLeft, dRight, dFront, dBack);
        if (minPen === dLeft) rx = b.minX - radius;
        else if (minPen === dRight) rx = b.maxX + radius;
        else if (minPen === dFront) rz = b.minZ - radius;
        else rz = b.maxZ + radius;
      }
    }
  }

  return {
    x: Math.max(bounds.minX + radius, Math.min(bounds.maxX - radius, rx)),
    z: Math.max(bounds.minZ + radius, Math.min(bounds.maxZ - radius, rz)),
  };
}

export function resolveTrenchVerticalStep(
  surfaces: readonly WalkableSurface[],
  x: number,
  prevY: number,
  prevVy: number,
  z: number,
  jumpQueued: boolean,
  wasGrounded: boolean,
  dt: number
): { y: number; vy: number; grounded: boolean } {
  let vy = prevVy;
  let grounded = wasGrounded;

  if (jumpQueued && grounded) {
    vy = JUMP_VELOCITY;
    grounded = false;
  }

  vy -= GRAVITY * dt;
  let nextY = prevY + vy * dt;

  let supportY = sampleTrenchGroundY(x, z);
  let ceilingY = Number.POSITIVE_INFINITY;

  for (let i = 0; i < surfaces.length; i++) {
    const s = surfaces[i];
    const h = sampleWalkableSurfaceHeight(s, x, z, 0.24);
    if (h === null) continue;
    const thickness = s.thickness ?? 0.35;
    const bottomY = h - thickness;

    if (prevY >= h - 0.58) {
      if (h > supportY) supportY = h;
    } else if (prevY + PLAYER_HEIGHT <= bottomY + 0.14 && nextY + PLAYER_HEIGHT > bottomY) {
      if (bottomY - PLAYER_HEIGHT < ceilingY) {
        ceilingY = bottomY - PLAYER_HEIGHT;
      }
    }
  }

  if (nextY > ceilingY && vy > 0) {
    nextY = ceilingY;
    vy = 0;
  }

  const snapTol = grounded && vy <= 0.1 ? 0.36 : 0.05;
  if (nextY <= supportY + snapTol && vy <= 0.25 && prevY >= supportY - 0.58) {
    nextY = supportY;
    vy = 0;
    grounded = true;
  } else if (nextY < supportY) {
    nextY = supportY;
    vy = 0;
    grounded = true;
  } else {
    grounded = false;
  }

  return { y: nextY, vy, grounded };
}

export class TrenchWarfareSimulation {
  public playerFaction: ConquestFaction = 'defender';
  public prepRemaining = 10;
  public higginsRampOpenRatio = 0;
  public awaitingSpawnSelect = false;
  public selectedSpawnSector: SectorId | null = null;
  public defenderScore = 0;
  public invaderScore = 0;
  public maxScore = 6000;
  public pointsPerKill = 5;
  public flagPointIntervalSec = 7;
  public winnerFaction: ConquestFaction | null = null;
  public matchTime = 0;

  public sectors: SectorState[] = [];
  public bots: ConquestBotEntity[] = [];

  private botDifficulty: BotDifficulty = 'tactical';
  private weapons: Record<WeaponId, WeaponSpec> = {};
  private baseAccuracy = 0.46;
  private losCursor = 0;
  private flagPointAccumulator = 0;
  private playerAlive = true;
  private playerX = 0;
  private playerY = 0;
  private playerZ = 60;
  private playerStanceHeight = EYE_HEIGHT;

  // Scratch buffers para evitar asignaciones por frame en cálculo de capturas
  private readonly defBodies = new Int16Array(TRINCHERAS_SECTORS.length);
  private readonly invBodies = new Int16Array(TRINCHERAS_SECTORS.length);
  private readonly minimapBlipsCache: MinimapBlip[] = [];

  public resetMatch(
    weapons: Record<WeaponId, WeaponSpec>,
    botDifficulty: BotDifficulty,
    baseLuaAccuracy: number,
    teamSize = 64,
    prepSeconds = 10,
    maxScore = 6000,
    pointsPerKill = 5,
    flagPointIntervalSec = 7,
    forcedFaction?: ConquestFaction
  ): {
    faction: ConquestFaction;
    initialSpawn: { x: number; y: number; z: number; yaw: number };
    awaitingSpawnSelect: boolean;
  } {
    this.weapons = weapons;
    this.botDifficulty = botDifficulty;
    this.baseAccuracy = baseLuaAccuracy;
    this.prepRemaining = Math.max(0, prepSeconds);
    this.higginsRampOpenRatio = this.prepRemaining <= 0 ? 1 : 0;
    this.maxScore = Math.max(100, Math.round(maxScore));
    this.pointsPerKill = Math.max(1, Math.round(pointsPerKill));
    this.flagPointIntervalSec = Math.max(1, flagPointIntervalSec);
    this.defenderScore = 0;
    this.invaderScore = 0;
    this.winnerFaction = null;
    this.matchTime = 0;
    this.losCursor = 0;
    this.flagPointAccumulator = 0;

    this.playerFaction = forcedFaction ?? (Math.random() < 0.5 ? 'defender' : 'invader');

    this.sectors = TRINCHERAS_SECTORS.map((s) => ({
      id: s.id,
      label: s.label,
      subtitle: s.subtitle,
      x: s.x,
      z: s.z,
      radius: s.radius,
      owner: s.initialOwner,
      captureProgress: s.initialOwner === 'invader' ? 1 : -1,
      lockedUncapturable: s.lockedUncapturable,
      isFinalStronghold: s.isFinalStronghold,
      canPlayerSpawn: false,
    }));
    this.refreshPlayerSpawnFlags();

    this.bots = [];
    const availableWeapons = BOT_WEAPON_POOL.filter((id) => Boolean(weapons[id]));
    const safeWeaponPool = availableWeapons.length > 0 ? availableWeapons : ['ak47'];

    // 64 por bando incluyendo al jugador -> 63 bots aliados + 64 bots enemigos = 127 bots + jugador (64vs64)
    const defCount = this.playerFaction === 'defender' ? teamSize - 1 : teamSize;
    const invCount = this.playerFaction === 'invader' ? teamSize - 1 : teamSize;

    let botIndex = 0;
    for (let i = 0; i < defCount; i++) {
      const wId = safeWeaponPool[i % safeWeaponPool.length];
      const pt = this.pickBotInitialSpawn('defender', i);
      this.bots.push(this.createBot(botIndex++, 'defender', wId, pt.x, pt.z, Math.PI));
    }
    for (let i = 0; i < invCount; i++) {
      const wId = safeWeaponPool[(i + 3) % safeWeaponPool.length];
      const pt = this.pickBotInitialSpawn('invader', i);
      this.bots.push(this.createBot(botIndex++, 'invader', wId, pt.x, pt.z, 0));
    }

    if (this.playerFaction === 'invader') {
      this.awaitingSpawnSelect = true;
      this.selectedSpawnSector = 'E';
      this.playerAlive = false;
      this.playerX = 0;
      this.playerY = 0.2;
      this.playerZ = 112;
      return {
        faction: this.playerFaction,
        initialSpawn: { x: 0, y: 0.2, z: 112, yaw: 0 },
        awaitingSpawnSelect: true,
      };
    }

    // Defensor inicia en tierra firme (zona trinchera frontal / búnker central) listo para prepararse 10s
    this.awaitingSpawnSelect = false;
    this.selectedSpawnSector = 'A1';
    this.playerAlive = true;
    const startPt = this.getSpawnPointForSector('A1', 'defender');
    this.playerX = startPt.x;
    this.playerY = startPt.y;
    this.playerZ = startPt.z;
    return {
      faction: this.playerFaction,
      initialSpawn: startPt,
      awaitingSpawnSelect: false,
    };
  }

  private createBot(
    index: number,
    faction: ConquestFaction,
    weaponId: WeaponId,
    x: number,
    z: number,
    yaw: number
  ): ConquestBotEntity {
    return {
      index,
      faction,
      weaponId,
      alive: true,
      hp: 100,
      maxHp: 100,
      x,
      y: sampleTrenchGroundY(x, z),
      z,
      yaw,
      pitch: 0,
      vx: 0,
      vz: 0,
      walkPhase: Math.random() * Math.PI * 2,
      firingFlashTimer: 0,
      shootCooldown: 0.3 + Math.random() * 0.9,
      burstRemaining: 0,
      respawnTimer: 0,
      targetSectorIdx: this.pickTargetSectorForBot(faction, index),
      targetBotIdx: -1,
      losTimer: (index % 8) * 0.04,
      hasLos: false,
      stanceOffset: 0,
      deathFall: 0,
    };
  }

  private pickBotInitialSpawn(faction: ConquestFaction, seed: number): { x: number; z: number } {
    if (faction === 'invader') {
      // Distribuidos dentro de las 6 lanchas Higgins LCVP en el punto E
      const craft = HIGGINS_LANDING_CRAFT[seed % HIGGINS_LANDING_CRAFT.length];
      const slotInBoat = Math.floor(seed / HIGGINS_LANDING_CRAFT.length);
      const col = (slotInBoat % 2 === 0 ? -0.7 : 0.7);
      const row = -2.6 + (Math.floor(slotInBoat / 2) % 5) * 1.45;
      return {
        x: craft.x + col + (Math.random() - 0.5) * 0.4,
        z: craft.z + row + (Math.random() - 0.5) * 0.35,
      };
    }

    // Defensores desplegados en tierra entre líneas A, B y C
    const defenderAnchors = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
    const secId = defenderAnchors[seed % defenderAnchors.length];
    const sec = TRINCHERAS_SECTORS.find((s) => s.id === secId)!;
    const angle = ((seed * 1.618) % 1) * Math.PI * 2;
    const dist = 4 + (seed % 9);
    return {
      x: Math.max(-110, Math.min(110, sec.x + Math.cos(angle) * dist)),
      z: Math.max(-120, Math.min(74, sec.z + Math.sin(angle) * dist)),
    };
  }

  public getSpawnPointForSector(
    sectorId: SectorId,
    faction: ConquestFaction
  ): { x: number; y: number; z: number; yaw: number } {
    if (sectorId === 'E') {
      const craft = HIGGINS_LANDING_CRAFT[Math.floor(Math.random() * HIGGINS_LANDING_CRAFT.length)];
      const x = craft.x + (Math.random() - 0.5) * 1.2;
      const z = craft.z - 1.2 + Math.random() * 2.2;
      return { x, y: 0.14, z, yaw: 0 };
    }

    const sec = this.sectors.find((s) => s.id === sectorId) ?? this.sectors[1];
    const angle = Math.random() * Math.PI * 2;
    const radius = 5 + Math.random() * 7;
    const offsetZ = faction === 'defender' ? -6 : 6;
    const rawX = sec.x + Math.cos(angle) * radius;
    const rawZ = sec.z + offsetZ + Math.sin(angle) * radius * 0.65;
    const resolved = resolveHorizontalWorldCollisions(rawX, 0, rawZ, PLAYER_RADIUS, TRINCHERAS_COLLIDERS);
    const groundY = sampleTrenchGroundY(resolved.x, resolved.z);
    let y = groundY;
    for (let i = 0; i < TRINCHERAS_SURFACES.length; i++) {
      const h = sampleWalkableSurfaceHeight(TRINCHERAS_SURFACES[i], resolved.x, resolved.z, 0);
      if (h !== null && h <= 0.3 && h > y) y = h;
    }
    return {
      x: resolved.x,
      y,
      z: resolved.z,
      yaw: faction === 'defender' ? Math.PI : 0,
    };
  }

  private pickTargetSectorForBot(faction: ConquestFaction, seed: number): number {
    // 0 es E (inexpugnable); capturables son 1..8 (A1..D2)
    if (faction === 'invader') {
      for (let step = 1; step < this.sectors.length; step++) {
        const idx = 1 + ((seed + step - 1) % (this.sectors.length - 1));
        if (this.sectors[idx].owner !== 'invader') return idx;
      }
      return 1 + (seed % (this.sectors.length - 1));
    }

    // Defensores priorizan recuperar/defender primera línea no capturada o mantener D1/D2
    for (let idx = 1; idx < this.sectors.length; idx++) {
      const s = this.sectors[idx];
      if (s.owner !== 'defender' || (seed % 3 === 0 && idx <= 4)) {
        return idx;
      }
    }
    return 1 + (seed % (this.sectors.length - 1));
  }

  public syncPlayerState(
    alive: boolean,
    x: number,
    y: number,
    z: number,
    eyeOffset: number
  ): void {
    this.playerAlive = alive;
    this.playerX = x;
    this.playerY = y;
    this.playerZ = z;
    this.playerStanceHeight = eyeOffset;
  }

  public getAvailablePlayerSpawns(): SectorId[] {
    return getAvailableSpawnSectors(this.sectors, this.playerFaction);
  }

  private refreshPlayerSpawnFlags(): void {
    const allowed = new Set(this.getAvailablePlayerSpawns());
    for (let i = 0; i < this.sectors.length; i++) {
      this.sectors[i].canPlayerSpawn = allowed.has(this.sectors[i].id);
    }
  }

  public tryPlayerSpawnAtSector(sectorId: SectorId): { x: number; y: number; z: number; yaw: number } | null {
    if (this.playerFaction === 'invader' && this.prepRemaining > 0) {
      return null;
    }
    const allowed = this.getAvailablePlayerSpawns();
    if (!allowed.includes(sectorId)) {
      return null;
    }
    this.selectedSpawnSector = sectorId;
    this.awaitingSpawnSelect = false;
    this.playerAlive = true;
    const pt = this.getSpawnPointForSector(sectorId, this.playerFaction);
    this.playerX = pt.x;
    this.playerY = pt.y;
    this.playerZ = pt.z;
    return pt;
  }

  public firePlayerShot(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    weapon: WeaponSpec
  ): {
    hitDist: number;
    hitKind: 'none' | 'body' | 'head' | 'world';
    killedBot: boolean;
    hitX: number;
    hitY: number;
    hitZ: number;
  } {
    const worldDist = raycastColliders(ox, oy, oz, dx, dy, dz, 220, TRINCHERAS_COLLIDERS);

    let bestDist = worldDist;
    let bestBot: ConquestBotEntity | null = null;
    let bestHead = false;

    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      if (!bot.alive || bot.faction === this.playerFaction) continue;

      const by = bot.y;
      const headY = by + 1.55 - bot.stanceOffset;
      const chestY = by + 1.12 - bot.stanceOffset * 0.6;
      const hipY = by + 0.65 - bot.stanceOffset * 0.3;

      for (let c = 0; c < 3; c++) {
        const cy = c === 0 ? headY : c === 1 ? chestY : hipY;
        const rad = c === 0 ? 0.28 : 0.44;
        const lx = ox - bot.x;
        const ly = oy - cy;
        const lz = oz - bot.z;
        const bCoef = lx * dx + ly * dy + lz * dz;
        const cCoef = lx * lx + ly * ly + lz * lz - rad * rad;
        const disc = bCoef * bCoef - cCoef;
        if (disc < 0) continue;
        const t = -bCoef - Math.sqrt(disc);
        if (t > 0.15 && t < bestDist) {
          bestDist = t;
          bestBot = bot;
          bestHead = c === 0;
        }
      }
    }

    const hitX = ox + dx * bestDist;
    const hitY = oy + dy * bestDist;
    const hitZ = oz + dz * bestDist;

    if (!bestBot) {
      return {
        hitDist: bestDist,
        hitKind: worldDist < 219 ? 'world' : 'none',
        killedBot: false,
        hitX,
        hitY,
        hitZ,
      };
    }

    const dmg = Math.round(weapon.damage * (bestHead ? weapon.headshotMultiplier : 1.0));
    bestBot.hp -= dmg;
    let killed = false;
    if (bestBot.hp <= 0) {
      killed = true;
      this.killBot(bestBot, 'Tú', weapon.name, 'ally', bestHead);
    }

    return {
      hitDist: bestDist,
      hitKind: bestHead ? 'head' : 'body',
      killedBot: killed,
      hitX,
      hitY,
      hitZ,
    };
  }

  public recordPlayerEliminated(): void {
    if (this.playerFaction === 'defender') {
      this.invaderScore = Math.min(this.maxScore, this.invaderScore + this.pointsPerKill);
    } else {
      this.defenderScore = Math.min(this.maxScore, this.defenderScore + this.pointsPerKill);
    }
  }

  private killBot(
    victim: ConquestBotEntity,
    killerName: string,
    weaponName: string,
    killerTeam: 'ally' | 'hostile',
    headshot: boolean
  ): void {
    victim.alive = false;
    victim.hp = 0;
    victim.respawnTimer = 4.6;
    victim.deathFall = 0.05;

    // +5 puntos al bando que realiza la eliminación
    if (victim.faction === 'defender') {
      this.invaderScore = Math.min(this.maxScore, this.invaderScore + this.pointsPerKill);
    } else {
      this.defenderScore = Math.min(this.maxScore, this.defenderScore + this.pointsPerKill);
    }

    const victimLabel = `${victim.faction === 'defender' ? 'DEF' : 'INV'}-${String(victim.index + 1).padStart(2, '0')}`;
    this.callbacks?.onKillFeed({
      killer: killerName,
      victim: victimLabel,
      weapon: weaponName,
      killerTeam,
      headshot,
    });
  }

  private callbacks: ConquestEventCallbacks | null = null;

  public step(dt: number, callbacks: ConquestEventCallbacks): void {
    this.callbacks = callbacks;
    if (this.winnerFaction) return;

    this.matchTime += dt;

    if (this.prepRemaining > 0) {
      this.prepRemaining = Math.max(0, this.prepRemaining - dt);
    }
    if (this.prepRemaining <= 0 && this.higginsRampOpenRatio < 1) {
      this.higginsRampOpenRatio = Math.min(1, this.higginsRampOpenRatio + dt * 0.9);
    }

    const profile = getBotDifficultyProfile(this.botDifficulty, this.baseAccuracy);
    const inPrep = this.prepRemaining > 0;

    // Contadores de cuerpos vivos por sector
    this.defBodies.fill(0);
    this.invBodies.fill(0);

    // Escaneo de presencia del jugador
    if (this.playerAlive && !this.awaitingSpawnSelect && !inPrep) {
      for (let s = 0; s < this.sectors.length; s++) {
        const sec = this.sectors[s];
        const dx = this.playerX - sec.x;
        const dz = this.playerZ - sec.z;
        if (dx * dx + dz * dz <= sec.radius * sec.radius) {
          if (this.playerFaction === 'defender') this.defBodies[s]++;
          else this.invBodies[s]++;
        }
      }
    }

    // Actualización de 127 bots (repartiendo raycasts pesados LOS para mantener 60 FPS)
    const losBudget = 24;
    const losStart = this.losCursor;
    this.losCursor = (this.losCursor + losBudget) % Math.max(1, this.bots.length);

    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      if (bot.firingFlashTimer > 0) bot.firingFlashTimer = Math.max(0, bot.firingFlashTimer - dt);

      if (!bot.alive) {
        if (bot.deathFall < 1) bot.deathFall = Math.min(1, bot.deathFall + dt * 3.5);
        bot.respawnTimer -= dt;
        if (bot.respawnTimer <= 0) {
          this.respawnBot(bot);
        }
        continue;
      }

      // Contabilizar en sectores si terminó la preparación
      if (!inPrep) {
        for (let s = 0; s < this.sectors.length; s++) {
          const sec = this.sectors[s];
          const dxs = bot.x - sec.x;
          const dzs = bot.z - sec.z;
          if (dxs * dxs + dzs * dzs <= sec.radius * sec.radius) {
            if (bot.faction === 'defender') this.defBodies[s]++;
            else this.invBodies[s]++;
          }
        }
      }

      // Invasores esperan dentro de sus lanchas Higgins durante los 10s iniciales
      if (inPrep && bot.faction === 'invader') {
        bot.yaw = 0;
        continue;
      }

      // Buscar objetivo más cercano dentro de 68m
      const weapon = this.weapons[bot.weaponId] ?? this.weapons.ak47;
      const engageRange = bot.weaponId === 'awm' ? 84 : bot.weaponId === 'mg42' ? 70 : 54;
      const engageRangeSq = engageRange * engageRange;

      let nearestTargetIdx = -1;
      let nearestDistSq = engageRangeSq;
      let targetX = 0;
      let targetY = 0;
      let targetZ = 0;

      // Comprobar jugador si es del bando rival
      if (
        !inPrep &&
        this.playerAlive &&
        !this.awaitingSpawnSelect &&
        bot.faction !== this.playerFaction
      ) {
        const pdx = this.playerX - bot.x;
        const pdz = this.playerZ - bot.z;
        const pDistSq = pdx * pdx + pdz * pdz;
        if (pDistSq < nearestDistSq) {
          nearestDistSq = pDistSq;
          nearestTargetIdx = -2;
          targetX = this.playerX;
          targetY = this.playerY + this.playerStanceHeight * 0.72;
          targetZ = this.playerZ;
        }
      }

      // Comprobar bots rivales (muestreo rápido de distancia)
      if (!inPrep) {
        for (let j = 0; j < this.bots.length; j++) {
          const other = this.bots[j];
          if (!other.alive || other.faction === bot.faction) continue;
          const bdx = other.x - bot.x;
          const bdz = other.z - bot.z;
          const dSq = bdx * bdx + bdz * bdz;
          if (dSq < nearestDistSq) {
            nearestDistSq = dSq;
            nearestTargetIdx = j;
            targetX = other.x;
            targetY = other.y + 1.25 - other.stanceOffset;
            targetZ = other.z;
          }
        }
      }

      bot.targetBotIdx = nearestTargetIdx;

      // Evaluar visibilidad por turnos (LOS budget) para mantener alto rendimiento
      bot.losTimer -= dt;
      const inLosWindow =
        (i >= losStart && i < losStart + losBudget) ||
        (losStart + losBudget > this.bots.length && i < (losStart + losBudget) % this.bots.length);

      if (nearestTargetIdx !== -1 && (inLosWindow || bot.losTimer <= 0)) {
        bot.losTimer = 0.24 + (i % 5) * 0.04;
        const dist = Math.max(0.5, Math.sqrt(nearestDistSq));
        const ox = bot.x;
        const oy = bot.y + 1.42 - bot.stanceOffset;
        const oz = bot.z;
        const dx = (targetX - ox) / dist;
        const dy = (targetY - oy) / dist;
        const dz = (targetZ - oz) / dist;
        const hitT = raycastColliders(ox, oy, oz, dx, dy, dz, dist, TRINCHERAS_COLLIDERS);
        bot.hasLos = hitT >= dist - 0.6;
      } else if (nearestTargetIdx === -1) {
        bot.hasLos = false;
      }

      // Movimiento táctico hacia sector asignado
      let sec = this.sectors[bot.targetSectorIdx];
      if (!sec || (bot.faction === 'invader' && sec.owner === 'invader')) {
        bot.targetSectorIdx = this.pickTargetSectorForBot(bot.faction, i + Math.floor(this.matchTime));
        sec = this.sectors[bot.targetSectorIdx];
      }

      const goalX = sec.x + Math.sin(i * 2.13) * (sec.radius * 0.55);
      const goalZ = sec.z + Math.cos(i * 1.71) * (sec.radius * 0.55);
      const toGoalX = goalX - bot.x;
      const toGoalZ = goalZ - bot.z;
      const goalDist = Math.hypot(toGoalX, toGoalZ);

      let moveSpeed = bot.weaponId === 'mg42' ? 3.55 : bot.weaponId === 'awm' ? 3.85 : 4.45;
      if (inPrep && bot.faction === 'defender') moveSpeed = 3.2;

      if (bot.hasLos && nearestDistSq < 18 * 18) {
        moveSpeed *= 0.25;
        bot.stanceOffset = 0.28;
      } else {
        bot.stanceOffset = sampleTrenchGroundY(bot.x, bot.z) < -0.4 ? 0.12 : 0;
      }

      if (goalDist > 2.2) {
        const inv = 1 / goalDist;
        const strafe = Math.sin(this.matchTime * 1.1 + i) * 0.22;
        const dirX = toGoalX * inv - toGoalZ * inv * strafe;
        const dirZ = toGoalZ * inv + toGoalX * inv * strafe;
        bot.vx = dirX * moveSpeed;
        bot.vz = dirZ * moveSpeed;
        const nextX = bot.x + bot.vx * dt;
        const nextZ = bot.z + bot.vz * dt;
        const resolved = resolveHorizontalWorldCollisions(nextX, bot.y, nextZ, 0.4, TRINCHERAS_COLLIDERS);
        bot.x = resolved.x;
        bot.z = resolved.z;
        bot.walkPhase += moveSpeed * dt * 2.1;
      } else {
        bot.vx = 0;
        bot.vz = 0;
      }

      bot.y = sampleTrenchGroundY(bot.x, bot.z);

      // Orientación y disparo
      const desiredYaw =
        bot.hasLos && nearestTargetIdx !== -1
          ? Math.atan2(-(targetX - bot.x), -(targetZ - bot.z))
          : goalDist > 0.5
            ? Math.atan2(-bot.vx, -bot.vz)
            : bot.yaw;
      let yawDelta = desiredYaw - bot.yaw;
      while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
      while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
      const maxTurn = profile.turnSpeedRad * dt;
      bot.yaw += Math.max(-maxTurn, Math.min(maxTurn, yawDelta));

      if (!inPrep && bot.hasLos && nearestTargetIdx !== -1) {
        bot.shootCooldown -= dt;
        if (bot.shootCooldown <= 0) {
          const interval = Math.max(0.085, 60 / Math.max(60, weapon?.rpm ?? 600));
          bot.shootCooldown = interval * (bot.weaponId === 'awm' ? 1.55 : 1.35 + Math.random() * 0.4);
          bot.firingFlashTimer = 0.06;

          const ox = bot.x;
          const oy = bot.y + 1.36 - bot.stanceOffset;
          const oz = bot.z;
          const dist = Math.max(1, Math.sqrt(nearestDistSq));
          const spreadFactor = Math.max(0.015, (1 - profile.accuracy) * 0.095);
          const tx = targetX + (Math.random() - 0.5) * dist * spreadFactor;
          const ty = targetY + (Math.random() - 0.5) * dist * spreadFactor * 0.7;
          const tz = targetZ + (Math.random() - 0.5) * dist * spreadFactor;

          const hitRoll = Math.random() < profile.accuracy * (bot.weaponId === 'awm' ? 0.58 : 0.44) * Math.max(0.25, 1 - dist / 95);
          const rawDmg = (weapon?.damage ?? 26) * profile.damageScale * (bot.weaponId === 'mg42' ? 0.48 : 0.62);

          if (hitRoll) {
            if (nearestTargetIdx === -2) {
              callbacks.onPlayerDamaged(Math.max(4, Math.round(rawDmg)), bot.x, bot.z);
            } else {
              const victim = this.bots[nearestTargetIdx];
              if (victim && victim.alive) {
                victim.hp -= Math.max(6, Math.round(rawDmg));
                if (victim.hp <= 0) {
                  const killerLabel = `${bot.faction === 'defender' ? 'DEF' : 'INV'}-${String(bot.index + 1).padStart(2, '0')}`;
                  const killerTeam = bot.faction === this.playerFaction ? 'ally' : 'hostile';
                  this.killBot(
                    victim,
                    killerLabel,
                    weapon?.name ?? bot.weaponId.toUpperCase(),
                    killerTeam,
                    Math.random() < 0.16
                  );
                }
              }
            }
          }

          callbacks.onBotShot(bot.weaponId, ox, oy, oz, tx, ty, tz, bot.faction);
        }
      }
    }

    // Actualizar captura de sectores A1..D2 (E permanece inexpugnable para los invasores)
    if (!inPrep) {
      let defFlags = 0;
      let invFlags = 0;
      for (let s = 0; s < this.sectors.length; s++) {
        this.sectors[s] = stepSectorCapture(
          this.sectors[s],
          this.defBodies[s],
          this.invBodies[s],
          dt
        );
        if (!this.sectors[s].lockedUncapturable) {
          if (this.sectors[s].owner === 'defender') defFlags++;
          else if (this.sectors[s].owner === 'invader') invFlags++;
        }
      }
      this.refreshPlayerSpawnFlags();

      // +1 punto cada 7 segundos por cada punto ocupado (A1..D2)
      this.flagPointAccumulator += dt;
      while (this.flagPointAccumulator >= this.flagPointIntervalSec) {
        this.flagPointAccumulator -= this.flagPointIntervalSec;
        if (defFlags > 0) {
          this.defenderScore = Math.min(this.maxScore, this.defenderScore + defFlags);
        }
        if (invFlags > 0) {
          this.invaderScore = Math.min(this.maxScore, this.invaderScore + invFlags);
        }
      }

      this.winnerFaction = checkConquestVictory(
        this.sectors,
        this.defenderScore,
        this.invaderScore,
        this.maxScore
      );
    }
  }

  private respawnBot(bot: ConquestBotEntity): void {
    const allowed = getAvailableSpawnSectors(this.sectors, bot.faction);
    if (allowed.length === 0) return;

    const chosenId = allowed[Math.floor(Math.random() * allowed.length)];
    const pt = this.getSpawnPointForSector(chosenId, bot.faction);
    bot.alive = true;
    bot.hp = bot.maxHp;
    bot.x = pt.x;
    bot.y = pt.y;
    bot.z = pt.z;
    bot.yaw = pt.yaw;
    bot.deathFall = 0;
    bot.hasLos = false;
    bot.targetSectorIdx = this.pickTargetSectorForBot(bot.faction, bot.index + Math.floor(this.matchTime));
  }

  public getMinimapBlips(): MinimapBlip[] {
    let writeIdx = 0;
    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      if (!bot.alive) continue;
      const team = bot.faction === this.playerFaction ? 'ally' : 'hostile';
      if (writeIdx < this.minimapBlipsCache.length) {
        const b = this.minimapBlipsCache[writeIdx];
        b.x = bot.x;
        b.z = bot.z;
        b.team = team;
        b.alive = true;
      } else {
        this.minimapBlipsCache.push({ x: bot.x, z: bot.z, team, alive: true });
      }
      writeIdx++;
    }
    this.minimapBlipsCache.length = writeIdx;
    return this.minimapBlipsCache;
  }

  public getAliveCounts(): { allies: number; hostiles: number } {
    let allies = this.playerAlive ? 1 : 0;
    let hostiles = 0;
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i];
      if (!b.alive) continue;
      if (b.faction === this.playerFaction) allies++;
      else hostiles++;
    }
    return { allies, hostiles };
  }
}
