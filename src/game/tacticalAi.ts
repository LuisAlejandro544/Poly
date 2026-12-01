/**
 * Inteligencia Artificial Táctica y Navegación A* para "Metropolitano".
 *
 * Modela comportamiento humano en combate urbano:
 * - Grilla de navegación 2D (72x72, resolución 1m) construida desde metropolitanoColliders.json.
 * - Pathfinding A* con suavizado de ruta (string-pulling) para rodear vehículos/contenedores
 *   y entrar/salir limpiamente de las 4 casas/edificios por sus puertas de 2.6m.
 * - Evaluación táctica de cobertura: al recibir daño o recargar, los bots buscan coberturas
 *   o interiores de edificios que rompan la línea de visión con la amenaza.
 * - Asomo táctico (peek), flanqueo por callejones laterales, memoria de última posición vista
 *   y percepción acústica de disparos cercanos.
 */

export interface ColliderBox {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  tag: string;
}

export type BotRole = 'assault' | 'flanker' | 'support';
export type BotTacticalMode = 'patrol' | 'enter_building' | 'engage' | 'seek_cover' | 'hunt' | 'reload';

export interface TacticalNode {
  x: number;
  z: number;
  kind: 'interior' | 'doorway' | 'cover' | 'flank' | 'plaza';
  buildingId?: number;
}

export interface SmartBot {
  id: number;
  team: 0 | 1; // 0 = Aliado, 1 = Hostil
  role: BotRole;
  mode: BotTacticalMode;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  deathTimer: number;
  state: 0 | 1 | 2 | 3; // 0=Idle, 1=Run, 2=Shoot, 3=Dead
  kills: number;

  // Combate y armas
  magAmmo: number;
  reloadTimer: number;
  fireCooldown: number;
  burstShotsLeft: number;
  reactionTimer: number;
  shootAnimTimer: number;
  underFireTimer: number;
  lastThreatX: number;
  lastThreatZ: number;
  lastThreatSeenTimer: number;

  // Navegación A*
  path: Array<{ x: number; z: number }>;
  pathIndex: number;
  goalX: number;
  goalZ: number;
  replanTimer: number;
  strafeDir: number;
  strafeTimer: number;
  holdTimer: number;
  stuckCheckTimer: number;
  lastCheckX: number;
  lastCheckZ: number;
}

export interface AiStepEvents {
  shots: Array<{
    sx: number;
    sy: number;
    sz: number;
    ex: number;
    ey: number;
    ez: number;
    team: 0 | 1;
    shooterId: number;
  }>;
  playerDamageEvents: Array<{
    fromX: number;
    fromZ: number;
    damage: number;
    killerBotId: number;
  }>;
  botKills: Array<{
    killerLabel: string;
    victimLabel: string;
    killerTeam: 'ally' | 'hostile';
  }>;
}

const GRID_MIN = -36;
const GRID_SIZE = 72; // 1m por celda: [-36, 36]
const BOT_RADIUS = 0.44;
const BOT_EYE_HEIGHT = 1.44;
const BOT_MAX_SPEED = 4.15;
const BOT_MAG_SIZE = 30;
const BOT_RELOAD_SEC = 1.85;

// Interiores y puertas exactas de las 4 casas/edificios de Metropolitano
const BUILDING_ZONES = [
  { id: 0, cx: -22.0, cz: 14.0, minX: -27.2, maxX: -16.8, minZ: 8.3, maxZ: 19.7, doorX: -15.1, doorZ: 14.0, peekX: -17.6, peekZ: 14.0 },
  { id: 1, cx: 22.0, cz: 14.0, minX: 16.8, maxX: 27.2, minZ: 8.3, maxZ: 19.7, doorX: 15.1, doorZ: 14.0, peekX: 17.6, peekZ: 14.0 },
  { id: 2, cx: -22.0, cz: -14.0, minX: -27.2, maxX: -16.8, minZ: -19.7, maxZ: -8.3, doorX: -15.1, doorZ: -14.0, peekX: -17.6, peekZ: -14.0 },
  { id: 3, cx: 22.0, cz: -14.0, minX: 16.8, maxX: 27.2, minZ: -19.7, maxZ: -8.3, doorX: 15.1, doorZ: -14.0, peekX: 17.6, peekZ: -14.0 },
];

export class TacticalAiManager {
  private colliders: ColliderBox[];
  private walkable: Uint8Array;
  private tacticalNodes: TacticalNode[] = [];
  public bots: SmartBot[] = [];

  constructor(colliders: ColliderBox[]) {
    this.colliders = colliders;
    this.walkable = new Uint8Array(GRID_SIZE * GRID_SIZE);
    this.buildNavigationGrid();
    this.buildTacticalNodes();
  }

  private gridIndex(gx: number, gz: number): number {
    return gz * GRID_SIZE + gx;
  }

  private worldToGrid(x: number, z: number): { gx: number; gz: number } {
    const gx = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(x - GRID_MIN)));
    const gz = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(z - GRID_MIN)));
    return { gx, gz };
  }

  private gridToWorld(gx: number, gz: number): { x: number; z: number } {
    return { x: GRID_MIN + gx + 0.5, z: GRID_MIN + gz + 0.5 };
  }

  private isPointBlocked(x: number, z: number, radius = BOT_RADIUS): boolean {
    if (x < -35.4 || x > 35.4 || z < -35.4 || z > 35.4) return true;
    for (const c of this.colliders) {
      if (c.minY >= 1.75 || c.maxY <= 0.08) continue;
      const cx = Math.max(c.minX, Math.min(x, c.maxX));
      const cz = Math.max(c.minZ, Math.min(z, c.maxZ));
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz < radius * radius) {
        return true;
      }
    }
    return false;
  }

  private buildNavigationGrid() {
    for (let gz = 0; gz < GRID_SIZE; gz++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const { x, z } = this.gridToWorld(gx, gz);
        this.walkable[this.gridIndex(gx, gz)] = this.isPointBlocked(x, z, BOT_RADIUS + 0.04) ? 0 : 1;
      }
    }
  }

  private buildTacticalNodes() {
    const nodes: TacticalNode[] = [];

    // 1. Puntos de entrada, asomo e interior de las 4 casas/edificios
    for (const b of BUILDING_ZONES) {
      nodes.push({ x: b.doorX, z: b.doorZ, kind: 'doorway', buildingId: b.id });
      nodes.push({ x: b.peekX, z: b.peekZ, kind: 'doorway', buildingId: b.id });
      nodes.push({ x: b.cx, z: b.cz, kind: 'interior', buildingId: b.id });
      nodes.push({ x: b.cx - 1.8, z: b.cz - 3.2, kind: 'interior', buildingId: b.id });
      nodes.push({ x: b.cx + 1.8, z: b.cz + 3.2, kind: 'interior', buildingId: b.id });
    }

    // 2. Coberturas tácticas derivadas alrededor de barreras, sacos, vehículos, contenedores y pilares
    for (const c of this.colliders) {
      if (c.tag === 'perimeter' || c.tag === 'building') continue;
      const mx = (c.minX + c.maxX) * 0.5;
      const mz = (c.minZ + c.maxZ) * 0.5;
      const candidates = [
        { x: mx, z: c.minZ - 1.1 },
        { x: mx, z: c.maxZ + 1.1 },
        { x: c.minX - 1.1, z: mz },
        { x: c.maxX + 1.1, z: mz },
      ];
      for (const p of candidates) {
        if (!this.isPointBlocked(p.x, p.z, BOT_RADIUS + 0.1)) {
          nodes.push({ x: p.x, z: p.z, kind: 'cover' });
        }
      }
    }

    // 3. Rutas de flanqueo exterior y plaza central del Metro
    const flankAndPlaza: Array<[number, number, TacticalNode['kind']]> = [
      [-31.5, -22, 'flank'],
      [-31.5, 22, 'flank'],
      [31.5, -22, 'flank'],
      [31.5, 22, 'flank'],
      [-31.5, -6, 'flank'],
      [31.5, 6, 'flank'],
      [0, 0, 'plaza'],
      [-2.2, 2.2, 'plaza'],
      [2.2, -2.2, 'plaza'],
      [-8.5, 0, 'plaza'],
      [8.5, 0, 'plaza'],
    ];
    for (const [x, z, kind] of flankAndPlaza) {
      if (!this.isPointBlocked(x, z, BOT_RADIUS + 0.1)) {
        nodes.push({ x, z, kind });
      }
    }

    this.tacticalNodes = nodes;
  }

  private findNearestWalkableCell(x: number, z: number): { gx: number; gz: number } {
    const start = this.worldToGrid(x, z);
    if (this.walkable[this.gridIndex(start.gx, start.gz)] === 1) return start;

    for (let r = 1; r <= 5; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          const ngx = start.gx + dx;
          const ngz = start.gz + dz;
          if (ngx >= 0 && ngx < GRID_SIZE && ngz >= 0 && ngz < GRID_SIZE) {
            if (this.walkable[this.gridIndex(ngx, ngz)] === 1) {
              return { gx: ngx, gz: ngz };
            }
          }
        }
      }
    }
    return start;
  }

  private hasWalkableLine(x1: number, z1: number, x2: number, z2: number): boolean {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const dist = Math.hypot(dx, dz);
    const steps = Math.ceil(dist / 0.45);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.isPointBlocked(x1 + dx * t, z1 + dz * t, BOT_RADIUS + 0.04)) {
        return false;
      }
    }
    return true;
  }

  /**
   * Calcula ruta A* sobre la grilla del mapa y aplica string-pulling para movimiento natural.
   */
  public computePath(sx: number, sz: number, tx: number, tz: number): Array<{ x: number; z: number }> {
    const start = this.findNearestWalkableCell(sx, sz);
    const goal = this.findNearestWalkableCell(tx, tz);

    if (start.gx === goal.gx && start.gz === goal.gz) {
      return [{ x: tx, z: tz }];
    }

    const total = GRID_SIZE * GRID_SIZE;
    const gScore = new Float32Array(total).fill(1e9);
    const fScore = new Float32Array(total).fill(1e9);
    const cameFrom = new Int32Array(total).fill(-1);
    const closed = new Uint8Array(total);
    const inOpen = new Uint8Array(total);

    const startIdx = this.gridIndex(start.gx, start.gz);
    const goalIdx = this.gridIndex(goal.gx, goal.gz);

    const open: number[] = [startIdx];
    gScore[startIdx] = 0;
    fScore[startIdx] = Math.hypot(goal.gx - start.gx, goal.gz - start.gz);
    inOpen[startIdx] = 1;

    const dirs: Array<[number, number, number]> = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, 1.414],
      [1, -1, 1.414],
      [-1, 1, 1.414],
      [-1, -1, 1.414],
    ];

    let found = false;
    let expansions = 0;

    while (open.length > 0 && expansions < 1600) {
      expansions++;
      let bestPos = 0;
      let bestF = fScore[open[0]];
      for (let i = 1; i < open.length; i++) {
        const f = fScore[open[i]];
        if (f < bestF) {
          bestF = f;
          bestPos = i;
        }
      }

      const current = open[bestPos];
      open[bestPos] = open[open.length - 1];
      open.pop();
      inOpen[current] = 0;
      closed[current] = 1;

      if (current === goalIdx) {
        found = true;
        break;
      }

      const cx = current % GRID_SIZE;
      const cz = Math.floor(current / GRID_SIZE);

      for (const [dx, dz, cost] of dirs) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nx >= GRID_SIZE || nz < 0 || nz >= GRID_SIZE) continue;
        const nIdx = this.gridIndex(nx, nz);
        if (closed[nIdx] || this.walkable[nIdx] === 0) continue;

        // Evitar cortar esquinas de paredes/puertas en diagonal
        if (dx !== 0 && dz !== 0) {
          if (
            this.walkable[this.gridIndex(cx + dx, cz)] === 0 ||
            this.walkable[this.gridIndex(cx, cz + dz)] === 0
          ) {
            continue;
          }
        }

        const tentativeG = gScore[current] + cost;
        if (tentativeG < gScore[nIdx]) {
          cameFrom[nIdx] = current;
          gScore[nIdx] = tentativeG;
          fScore[nIdx] = tentativeG + Math.hypot(goal.gx - nx, goal.gz - nz);
          if (!inOpen[nIdx]) {
            open.push(nIdx);
            inOpen[nIdx] = 1;
          }
        }
      }
    }

    if (!found) {
      return [{ x: tx, z: tz }];
    }

    const raw: Array<{ x: number; z: number }> = [];
    let cur = goalIdx;
    while (cur !== -1 && cur !== startIdx) {
      const gx = cur % GRID_SIZE;
      const gz = Math.floor(cur / GRID_SIZE);
      raw.push(this.gridToWorld(gx, gz));
      cur = cameFrom[cur];
    }
    raw.reverse();

    if (raw.length === 0) return [{ x: tx, z: tz }];

    // Suavizado (string-pulling) para caminar de forma natural por puertas y pasillos
    const smoothed: Array<{ x: number; z: number }> = [];
    let anchorX = sx;
    let anchorZ = sz;
    let i = 0;
    while (i < raw.length) {
      let furthest = i;
      for (let j = raw.length - 1; j > i; j--) {
        if (this.hasWalkableLine(anchorX, anchorZ, raw[j].x, raw[j].z)) {
          furthest = j;
          break;
        }
      }
      smoothed.push(raw[furthest]);
      anchorX = raw[furthest].x;
      anchorZ = raw[furthest].z;
      i = furthest + 1;
    }

    return smoothed;
  }

  public raycastWorldDist(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number
  ): number {
    let closest = maxDist;
    if (dy < -1e-5 && oy > 0) {
      const tf = -oy / dy;
      if (tf > 0 && tf < closest) closest = tf;
    }
    const invDx = Math.abs(dx) > 1e-6 ? 1 / dx : 1e9;
    const invDy = Math.abs(dy) > 1e-6 ? 1 / dy : 1e9;
    const invDz = Math.abs(dz) > 1e-6 ? 1 / dz : 1e9;

    for (const b of this.colliders) {
      const t1 = (b.minX - ox) * invDx;
      const t2 = (b.maxX - ox) * invDx;
      const t3 = (b.minY - oy) * invDy;
      const t4 = (b.maxY - oy) * invDy;
      const t5 = (b.minZ - oz) * invDz;
      const t6 = (b.maxZ - oz) * invDz;

      const tmin = Math.max(Math.min(t1, t2), Math.min(t3, t4), Math.min(t5, t6));
      const tmax = Math.min(Math.max(t1, t2), Math.max(t3, t4), Math.max(t5, t6));

      if (tmax >= 0 && tmin <= tmax && tmin > 0 && tmin < closest) {
        closest = tmin;
      }
    }
    return closest;
  }

  public hasLineOfSight(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number): boolean {
    const vx = x2 - x1;
    const vy = y2 - y1;
    const vz = z2 - z1;
    const dist = Math.hypot(vx, vy, vz);
    if (dist < 0.08) return true;
    const hit = this.raycastWorldDist(x1, y1, z1, vx / dist, vy / dist, vz / dist, dist);
    return hit >= dist - 0.16;
  }

  private resolveCollisions(x: number, z: number): { x: number; z: number } {
    let rx = x;
    let rz = z;
    for (let pass = 0; pass < 2; pass++) {
      for (const b of this.colliders) {
        if (b.maxY <= 0.08 || b.minY >= 1.75) continue;
        const cx = Math.max(b.minX, Math.min(rx, b.maxX));
        const cz = Math.max(b.minZ, Math.min(rz, b.maxZ));
        const dx = rx - cx;
        const dz = rz - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < BOT_RADIUS * BOT_RADIUS) {
          if (d2 > 1e-6) {
            const d = Math.sqrt(d2);
            const push = BOT_RADIUS - d;
            rx += (dx / d) * push;
            rz += (dz / d) * push;
          } else {
            const left = Math.abs(rx - b.minX);
            const right = Math.abs(b.maxX - rx);
            const front = Math.abs(rz - b.minZ);
            const back = Math.abs(b.maxZ - rz);
            const m = Math.min(left, right, front, back);
            if (m === left) rx = b.minX - BOT_RADIUS;
            else if (m === right) rx = b.maxX + BOT_RADIUS;
            else if (m === front) rz = b.minZ - BOT_RADIUS;
            else rz = b.maxZ + BOT_RADIUS;
          }
        }
      }
    }
    return {
      x: Math.max(-35.2, Math.min(35.2, rx)),
      z: Math.max(-35.2, Math.min(35.2, rz)),
    };
  }

  private spawnPointFor(team: 0 | 1, slot: number): { x: number; z: number } {
    const offsets = [-14.0, -6.5, 6.5, 14.0, 0.0, -26.0, 26.0];
    return {
      x: offsets[slot % offsets.length],
      z: team === 0 ? 29.5 : -29.5,
    };
  }

  public resetMatch(alliesCount: number, hostilesCount: number) {
    this.bots = [];
    const roles: BotRole[] = ['assault', 'flanker', 'support'];
    let idCounter = 1;

    const addBot = (team: 0 | 1, slot: number) => {
      const sp = this.spawnPointFor(team, slot);
      const role = roles[slot % roles.length];
      const bot: SmartBot = {
        id: idCounter++,
        team,
        role,
        mode: 'patrol',
        x: sp.x,
        y: 0,
        z: sp.z,
        yaw: team === 0 ? 0 : Math.PI,
        hp: 100,
        maxHp: 100,
        alive: true,
        respawnTimer: 0,
        deathTimer: 0,
        state: 1,
        kills: 0,
        magAmmo: BOT_MAG_SIZE,
        reloadTimer: 0,
        fireCooldown: 0.35 + slot * 0.14,
        burstShotsLeft: 4,
        reactionTimer: 0.16,
        shootAnimTimer: 0,
        underFireTimer: 0,
        lastThreatX: 0,
        lastThreatZ: 0,
        lastThreatSeenTimer: 0,
        path: [],
        pathIndex: 0,
        goalX: sp.x,
        goalZ: team === 0 ? 6 : -6,
        replanTimer: 0,
        strafeDir: slot % 2 === 0 ? 1 : -1,
        strafeTimer: 1.4,
        holdTimer: 0,
        stuckCheckTimer: 0.8,
        lastCheckX: sp.x,
        lastCheckZ: sp.z,
      };
      this.assignTacticalGoal(bot, undefined, undefined, true);
      this.bots.push(bot);
    };

    for (let i = 0; i < alliesCount; i++) addBot(0, i);
    for (let i = 0; i < hostilesCount; i++) addBot(1, i);
  }

  private assignTacticalGoal(
    bot: SmartBot,
    threatX?: number,
    threatZ?: number,
    forceImmediate = false
  ) {
    // 1. Si busca cobertura o recarga ante una amenaza conocida, priorizar nodos que bloqueen LOS
    if ((bot.mode === 'seek_cover' || bot.mode === 'reload') && threatX !== undefined && threatZ !== undefined) {
      let bestNode: TacticalNode | null = null;
      let bestScore = -1e9;
      for (const n of this.tacticalNodes) {
        const dSelf = Math.hypot(n.x - bot.x, n.z - bot.z);
        if (dSelf < 1.2 || dSelf > 22) continue;
        const blocksLos = !this.hasLineOfSight(n.x, 1.35, n.z, threatX, 1.45, threatZ);
        let score = blocksLos ? 70 : -15;
        if (n.kind === 'interior' || n.kind === 'doorway') score += 18;
        if (n.kind === 'cover') score += 12;
        score -= dSelf * 1.8;

        for (const other of this.bots) {
          if (other.id !== bot.id && other.alive && other.team === bot.team) {
            if (Math.hypot(other.x - n.x, other.z - n.z) < 2.2) score -= 24;
          }
        }
        if (score > bestScore) {
          bestScore = score;
          bestNode = n;
        }
      }
      if (bestNode) {
        this.setGoal(bot, bestNode.x, bestNode.z, forceImmediate);
        return;
      }
    }

    // 2. Si persigue la última posición vista de un enemigo, flanquear o entrar tras él
    if (bot.mode === 'hunt' && bot.lastThreatSeenTimer > 0) {
      this.setGoal(bot, bot.lastThreatX, bot.lastThreatZ, forceImmediate);
      return;
    }

    // 3. Patrulla inteligente según rol: entrar a casas, flanquear callejones o tomar plaza
    const candidates = this.tacticalNodes.filter((n) => {
      if (bot.role === 'flanker') {
        return n.kind === 'interior' || n.kind === 'doorway' || n.kind === 'flank';
      }
      if (bot.role === 'support') {
        return n.kind === 'cover' || n.kind === 'doorway' || n.kind === 'plaza';
      }
      return n.kind === 'plaza' || n.kind === 'cover' || n.kind === 'interior' || n.kind === 'doorway';
    });

    // Sesgo hacia el sector medio o lado enemigo según equipo
    const weighted = candidates.filter((n) => {
      const dist = Math.hypot(n.x - bot.x, n.z - bot.z);
      if (dist < 4.5) return false;
      if (bot.team === 0) return n.z <= 22;
      return n.z >= -22;
    });

    const pool = weighted.length > 0 ? weighted : candidates;
    const picked = pool[Math.floor(Math.random() * pool.length)] ?? { x: 0, z: 0, kind: 'plaza' };
    if (picked.kind === 'interior' || picked.kind === 'doorway') {
      bot.mode = 'enter_building';
    } else {
      bot.mode = 'patrol';
    }
    this.setGoal(bot, picked.x, picked.z, forceImmediate);
  }

  private setGoal(bot: SmartBot, gx: number, gz: number, immediate = false) {
    bot.goalX = gx;
    bot.goalZ = gz;
    if (immediate || bot.replanTimer <= 0 || bot.path.length === 0) {
      bot.path = this.computePath(bot.x, bot.z, gx, gz);
      bot.pathIndex = 0;
      bot.replanTimer = 0.65;
    }
  }

  /**
   * Notifica a los bots cercanos cuando el jugador dispara (percepción auditiva).
   */
  public notifyGunshot(shooterX: number, shooterZ: number, shooterTeam: 0 | 1, radius = 24) {
    for (const bot of this.bots) {
      if (!bot.alive || bot.team === shooterTeam) continue;
      const dist = Math.hypot(shooterX - bot.x, shooterZ - bot.z);
      if (dist < radius && bot.mode !== 'engage' && bot.mode !== 'seek_cover') {
        bot.lastThreatX = shooterX;
        bot.lastThreatZ = shooterZ;
        bot.lastThreatSeenTimer = 4.0;
        bot.mode = 'hunt';
        this.setGoal(bot, shooterX, shooterZ, true);
      }
    }
  }

  /**
   * Evalúa impacto del disparo del jugador contra las hitboxes de bots hostiles.
   */
  public raycastPlayerShot(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    worldMaxT: number,
    baseDamage: number,
    headshotMult: number
  ): {
    hitType: 0 | 2 | 3;
    hx: number;
    hy: number;
    hz: number;
    killedBotId: number;
    damageDealt: number;
  } {
    let bestBot: SmartBot | null = null;
    let bestT = worldMaxT;
    let bestHead = false;

    for (const bot of this.bots) {
      if (!bot.alive || bot.team === 0) continue;

      const tHead = raySphere(ox, oy, oz, dx, dy, dz, bot.x, bot.y + 1.56, bot.z, 0.25);
      if (tHead !== null && tHead < bestT) {
        bestT = tHead;
        bestBot = bot;
        bestHead = true;
      }

      for (const cy of [bot.y + 1.12, bot.y + 0.65]) {
        const tBody = raySphere(ox, oy, oz, dx, dy, dz, bot.x, cy, bot.z, 0.40);
        if (tBody !== null && tBody < bestT) {
          bestT = tBody;
          bestBot = bot;
          bestHead = false;
        }
      }
    }

    if (!bestBot) {
      return { hitType: 0, hx: ox + dx * worldMaxT, hy: oy + dy * worldMaxT, hz: oz + dz * worldMaxT, killedBotId: 0, damageDealt: 0 };
    }

    const falloff = Math.max(0.65, 1.0 - (bestT / 120) * 0.25);
    const dmg = baseDamage * falloff * (bestHead ? headshotMult : 1.0);
    bestBot.hp -= dmg;
    bestBot.underFireTimer = 2.4;
    bestBot.lastThreatX = ox;
    bestBot.lastThreatZ = oz;
    bestBot.lastThreatSeenTimer = 4.5;

    // Al recibir fuego, reaccionar buscando cobertura si queda vivo
    if (bestBot.hp > 0 && (bestBot.hp < 55 || bestBot.magAmmo < 6)) {
      bestBot.mode = 'seek_cover';
      this.assignTacticalGoal(bestBot, ox, oz, true);
    }

    let killedBotId = 0;
    if (bestBot.hp <= 0) {
      bestBot.hp = 0;
      bestBot.alive = false;
      bestBot.state = 3;
      bestBot.deathTimer = 1.1;
      killedBotId = bestBot.id;
    }

    return {
      hitType: bestHead ? 3 : 2,
      hx: ox + dx * bestT,
      hy: oy + dy * bestT,
      hz: oz + dz * bestT,
      killedBotId,
      damageDealt: dmg,
    };
  }

  public step(
    dt: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    playerAlive: boolean,
    botAccuracy: number,
    respawnDelay: number
  ): AiStepEvents {
    const events: AiStepEvents = {
      shots: [],
      playerDamageEvents: [],
      botKills: [],
    };

    for (const bot of this.bots) {
      if (!bot.alive) {
        bot.deathTimer = Math.max(0, bot.deathTimer - dt);
        bot.respawnTimer -= dt;
        if (bot.respawnTimer <= 0) {
          const sp = this.spawnPointFor(bot.team, bot.id);
          bot.x = sp.x;
          bot.y = 0;
          bot.z = sp.z;
          bot.hp = bot.maxHp;
          bot.alive = true;
          bot.magAmmo = BOT_MAG_SIZE;
          bot.reloadTimer = 0;
          bot.underFireTimer = 0;
          bot.lastThreatSeenTimer = 0;
          bot.mode = 'patrol';
          bot.state = 1;
          this.assignTacticalGoal(bot, undefined, undefined, true);
        }
        continue;
      }

      bot.shootAnimTimer = Math.max(0, bot.shootAnimTimer - dt);
      bot.underFireTimer = Math.max(0, bot.underFireTimer - dt);
      bot.lastThreatSeenTimer = Math.max(0, bot.lastThreatSeenTimer - dt);
      bot.replanTimer = Math.max(0, bot.replanTimer - dt);
      bot.fireCooldown = Math.max(0, bot.fireCooldown - dt);

      // Gestión de recarga
      if (bot.reloadTimer > 0) {
        bot.reloadTimer -= dt;
        if (bot.reloadTimer <= 0) {
          bot.magAmmo = BOT_MAG_SIZE;
          bot.burstShotsLeft = 4 + Math.floor(Math.random() * 3);
          if (bot.mode === 'reload') bot.mode = 'patrol';
        }
      }

      // Buscar enemigo más cercano con línea de visión
      let targetKind: 'none' | 'player' | 'bot' = 'none';
      let targetBot: SmartBot | null = null;
      let tx = 0;
      let ty = 1.35;
      let tz = 0;
      let bestDist = 52;

      if (bot.team === 1 && playerAlive) {
        const d = Math.hypot(playerX - bot.x, playerZ - bot.z);
        if (d < bestDist && this.hasLineOfSight(bot.x, BOT_EYE_HEIGHT, bot.z, playerX, playerY + 1.38, playerZ)) {
          bestDist = d;
          targetKind = 'player';
          tx = playerX;
          ty = playerY + 1.32;
          tz = playerZ;
        }
      }

      for (const other of this.bots) {
        if (!other.alive || other.team === bot.team) continue;
        const d = Math.hypot(other.x - bot.x, other.z - bot.z);
        if (d < bestDist && this.hasLineOfSight(bot.x, BOT_EYE_HEIGHT, bot.z, other.x, 1.35, other.z)) {
          bestDist = d;
          targetKind = 'bot';
          targetBot = other;
          tx = other.x;
          ty = 1.35;
          tz = other.z;
        }
      }

      let moveX = 0;
      let moveZ = 0;
      let speed = BOT_MAX_SPEED;

      if (targetKind !== 'none') {
        bot.lastThreatX = tx;
        bot.lastThreatZ = tz;
        bot.lastThreatSeenTimer = 4.5;

        const toX = (tx - bot.x) / Math.max(0.01, bestDist);
        const toZ = (tz - bot.z) / Math.max(0.01, bestDist);
        bot.yaw = Math.atan2(-toX, -toZ);

        if (bot.magAmmo <= 0 && bot.reloadTimer <= 0) {
          bot.reloadTimer = BOT_RELOAD_SEC;
          bot.mode = 'reload';
          this.assignTacticalGoal(bot, tx, tz, true);
        }

        // Si está herido o recargando, retroceder/correr hacia cobertura siguiendo A*
        if (bot.mode === 'reload' || (bot.hp < 36 && bot.underFireTimer > 0.5)) {
          bot.mode = 'seek_cover';
          const stepVec = this.followPath(bot);
          moveX = stepVec.mx;
          moveZ = stepVec.mz;
        } else {
          bot.mode = 'engage';
          bot.strafeTimer -= dt;
          if (bot.strafeTimer <= 0) {
            bot.strafeTimer = 0.8 + Math.random() * 1.1;
            bot.strafeDir = -bot.strafeDir;
          }

          // Strafe táctico / peek manteniendo distancia según rol
          const desiredDist = bot.role === 'support' ? 18 : bot.role === 'flanker' ? 9.5 : 12.5;
          const push = bestDist > desiredDist + 2.5 ? 0.52 : bestDist < desiredDist - 3.0 ? -0.45 : 0.0;
          const perpX = -toZ * bot.strafeDir;
          const perpZ = toX * bot.strafeDir;
          moveX = toX * push + perpX * 0.72;
          moveZ = toZ * push + perpZ * 0.72;
          speed = BOT_MAX_SPEED * 0.84;

          // Tiempo de reacción humano antes de abrir fuego
          bot.reactionTimer = Math.max(0, bot.reactionTimer - dt);
          if (bot.reactionTimer <= 0 && bot.fireCooldown <= 0 && bot.reloadTimer <= 0 && bot.magAmmo > 0) {
            bot.magAmmo--;
            bot.burstShotsLeft--;
            bot.shootAnimTimer = 0.16;

            if (bot.burstShotsLeft <= 0) {
              bot.fireCooldown = 0.42 + Math.random() * 0.35;
              bot.burstShotsLeft = 3 + Math.floor(Math.random() * 4);
            } else {
              bot.fireCooldown = 0.12 + Math.random() * 0.08;
            }

            const distFactor = Math.max(0.32, 1.0 - bestDist / 60);
            const movingPenalty = 0.88;
            const hit = Math.random() < botAccuracy * distFactor * movingPenalty;

            const muzzleX = bot.x - Math.sin(bot.yaw) * 0.55;
            const muzzleZ = bot.z - Math.cos(bot.yaw) * 0.55;
            const ex = hit ? tx : tx + (Math.random() - 0.5) * 2.2;
            const ey = hit ? ty : ty + (Math.random() - 0.5) * 1.2;
            const ez = hit ? tz : tz + (Math.random() - 0.5) * 2.2;

            events.shots.push({
              sx: muzzleX,
              sy: 1.38,
              sz: muzzleZ,
              ex,
              ey,
              ez,
              team: bot.team,
              shooterId: bot.id,
            });

            if (hit) {
              const dmg = 8.5 + Math.random() * 5.0;
              if (targetKind === 'player') {
                events.playerDamageEvents.push({
                  fromX: bot.x,
                  fromZ: bot.z,
                  damage: dmg,
                  killerBotId: bot.id,
                });
              } else if (targetBot) {
                targetBot.hp -= dmg;
                targetBot.underFireTimer = 2.0;
                targetBot.lastThreatX = bot.x;
                targetBot.lastThreatZ = bot.z;
                targetBot.lastThreatSeenTimer = 4.0;
                if (targetBot.hp > 0 && targetBot.hp < 45) {
                  targetBot.mode = 'seek_cover';
                  this.assignTacticalGoal(targetBot, bot.x, bot.z, true);
                }
                if (targetBot.hp <= 0) {
                  targetBot.hp = 0;
                  targetBot.alive = false;
                  targetBot.state = 3;
                  targetBot.deathTimer = 1.1;
                  targetBot.respawnTimer = respawnDelay;
                  bot.kills++;
                  events.botKills.push({
                    killerLabel: `${bot.team === 0 ? 'Aliado' : 'Hostil'} #${bot.id}`,
                    victimLabel: `${targetBot.team === 0 ? 'Aliado' : 'Hostil'} #${targetBot.id}`,
                    killerTeam: bot.team === 0 ? 'ally' : 'hostile',
                  });
                }
              }
            }
          }
        }
      } else {
        // Sin línea de visión directa: recargar si el cargador está bajo, perseguir última posición o entrar a edificios/coberturas
        bot.reactionTimer = 0.14;
        if (bot.magAmmo < 12 && bot.reloadTimer <= 0) {
          bot.reloadTimer = BOT_RELOAD_SEC;
        }

        if (bot.lastThreatSeenTimer > 0 && bot.mode !== 'seek_cover') {
          bot.mode = 'hunt';
          this.setGoal(bot, bot.lastThreatX, bot.lastThreatZ, false);
        }

        const stepVec = this.followPath(bot);
        moveX = stepVec.mx;
        moveZ = stepVec.mz;

        if (moveX === 0 && moveZ === 0) {
          // Llegó a la habitación/cobertura: vigilar brevemente mirando hacia la avenida/puerta antes de rotar
          if (bot.holdTimer <= 0) {
            bot.holdTimer = 1.1 + Math.random() * 1.4;
            const lookTargetZ = bot.team === 0 ? -10 : 10;
            bot.yaw = Math.atan2(-(0 - bot.x), -(lookTargetZ - bot.z));
          } else {
            bot.holdTimer -= dt;
            if (bot.holdTimer <= 0) {
              bot.mode = 'patrol';
              this.assignTacticalGoal(bot, undefined, undefined, true);
            }
          }
        } else {
          bot.yaw = Math.atan2(-moveX, -moveZ);
        }
      }

      // Aplicar movimiento con colisión contra mapa y separación suave entre bots
      const mlen = Math.hypot(moveX, moveZ);
      if (mlen > 0.05) {
        const stepX = bot.x + (moveX / mlen) * speed * dt;
        const stepZ = bot.z + (moveZ / mlen) * speed * dt;
        const resolved = this.resolveCollisions(stepX, stepZ);
        let sepX = resolved.x;
        let sepZ = resolved.z;

        for (const other of this.bots) {
          if (other.id === bot.id || !other.alive) continue;
          const sx = sepX - other.x;
          const sz = sepZ - other.z;
          const d2 = sx * sx + sz * sz;
          if (d2 < 1.05 && d2 > 1e-5) {
            const d = Math.sqrt(d2);
            const push = (1.02 - d) * 0.5;
            sepX += (sx / d) * push;
            sepZ += (sz / d) * push;
          }
        }

        const finalPos = this.resolveCollisions(sepX, sepZ);
        bot.x = finalPos.x;
        bot.z = finalPos.z;
        bot.state = bot.shootAnimTimer > 0 ? 2 : 1;

        // Detector anti-atasco: si apenas se movió en 0.7s, recalcular ruta A*
        bot.stuckCheckTimer -= dt;
        if (bot.stuckCheckTimer <= 0) {
          const moved = Math.hypot(bot.x - bot.lastCheckX, bot.z - bot.lastCheckZ);
          bot.lastCheckX = bot.x;
          bot.lastCheckZ = bot.z;
          bot.stuckCheckTimer = 0.75;
          if (moved < 0.25) {
            bot.path = [];
            this.assignTacticalGoal(bot, undefined, undefined, true);
          }
        }
      } else {
        bot.state = bot.shootAnimTimer > 0 ? 2 : 0;
      }
    }

    return events;
  }

  private followPath(bot: SmartBot): { mx: number; mz: number } {
    if (bot.pathIndex >= bot.path.length) {
      return { mx: 0, mz: 0 };
    }
    const wp = bot.path[bot.pathIndex];
    const dx = wp.x - bot.x;
    const dz = wp.z - bot.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.65) {
      bot.pathIndex++;
      if (bot.pathIndex >= bot.path.length) {
        return { mx: 0, mz: 0 };
      }
      const nextWp = bot.path[bot.pathIndex];
      const ndx = nextWp.x - bot.x;
      const ndz = nextWp.z - bot.z;
      const nd = Math.hypot(ndx, ndz);
      return nd > 0.01 ? { mx: ndx / nd, mz: ndz / nd } : { mx: 0, mz: 0 };
    }
    return { mx: dx / dist, mz: dz / dist };
  }
}

function raySphere(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cy: number,
  cz: number,
  r: number
): number | null {
  const lx = ox - cx;
  const ly = oy - cy;
  const lz = oz - cz;
  const b = lx * dx + ly * dy + lz * dz;
  const c = lx * lx + ly * ly + lz * lz - r * r;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t > 0.05 ? t : null;
}
