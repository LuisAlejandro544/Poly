/**
 * Motor de físicas verticales y superficies escalables en TypeScript/Three.js.
 *
 * Lógica y propósito:
 * - Resuelve la altura del jugador sobre rampas inclinadas, plataformas elevadas,
 *   segundas plantas de edificios, pasarelas metálicas, el techo del Metro y cajas/escombros.
 * - Mantiene colisiones sólidas por altura (solo bloquea cajas que intersectan el cuerpo en Y)
 *   para permitir pasar por debajo de pasarelas y caminar por encima sin atascos.
 * - Incluye cálculo de pitch compensado cuando el jugador dispara desde altura elevada
 *   si el binario WASM empaquetado aún no cuenta con sincronización de altura nativa.
 */

import { sampleWalkableSurfaceHeight } from '../rules';
import type { ColliderBox, WalkableSurface } from '../types';

const PLAYER_RADIUS = 0.42;
const PLAYER_HEIGHT = 1.72;
const EYE_HEIGHT = 1.54;
const GRAVITY = 22.0;
const JUMP_VELOCITY = 7.8;
const STEP_UP_MAX = 0.58;

export interface VerticalClimbStepResult {
  y: number;
  vy: number;
  grounded: boolean;
  standingOnSurface: boolean;
}

/**
 * Resuelve un paso de movimiento vertical (salto, gravedad, subida suave por rampas y apoyo
 * sobre plataformas) sobre la lista de superficies escalables del mapa.
 */
export function resolveVerticalClimbStep(
  surfaces: readonly WalkableSurface[],
  x: number,
  prevY: number,
  prevVy: number,
  z: number,
  jumpQueued: boolean,
  wasGrounded: boolean,
  dt: number
): VerticalClimbStepResult {
  let vy = prevVy;
  let grounded = wasGrounded;

  if (jumpQueued && grounded) {
    vy = JUMP_VELOCITY;
    grounded = false;
  }

  vy -= GRAVITY * dt;
  let nextY = prevY + vy * dt;

  // Encontrar la superficie más alta válida bajo los pies del jugador (sin atravesar techos desde abajo)
  let supportY = 0;
  let ceilingY = Number.POSITIVE_INFINITY;

  for (let i = 0; i < surfaces.length; i++) {
    const s = surfaces[i];
    const h = sampleWalkableSurfaceHeight(s, x, z, 0.24);
    if (h === null) continue;

    const thickness = s.thickness ?? 0.35;
    const bottomY = h - thickness;

    // Si los pies del jugador están por encima o dentro del margen de step-up, puede apoyarse encima
    if (prevY >= h - STEP_UP_MAX) {
      if (h > supportY) {
        supportY = h;
      }
    } else if (prevY + PLAYER_HEIGHT <= bottomY + 0.12 && nextY + PLAYER_HEIGHT > bottomY) {
      // Colisión de cabeza contra parte inferior de plataforma/techo
      if (bottomY - PLAYER_HEIGHT < ceilingY) {
        ceilingY = bottomY - PLAYER_HEIGHT;
      }
    }
  }

  if (nextY > ceilingY && vy > 0) {
    nextY = ceilingY;
    vy = 0;
  }

  // Adherencia suave al bajar o subir rampas cuando estaba apoyado
  const snapTolerance = grounded && vy <= 0.1 ? 0.34 : 0.04;
  if (nextY <= supportY + snapTolerance && vy <= 0.2 && prevY >= supportY - STEP_UP_MAX) {
    nextY = supportY;
    vy = 0;
    grounded = true;
  } else if (nextY <= 0) {
    nextY = 0;
    vy = 0;
    grounded = true;
  } else {
    grounded = false;
  }

  return {
    y: nextY,
    vy,
    grounded,
    standingOnSurface: nextY > 0.08,
  };
}

/**
 * Calcula un pitch compensado desde la altura del suelo WASM (y=1.54) hacia el punto exacto
 * donde impacta el rayo real de la cámara elevada (px, py + EYE_HEIGHT, pz).
 * Permite disparar desde techos, pasarelas o segundas plantas contra bots en el suelo.
 */
export function computeCompensatedElevatedShotPitch(
  px: number,
  py: number,
  pz: number,
  yaw: number,
  pitch: number,
  colliders: readonly ColliderBox[],
  surfaces: readonly WalkableSurface[],
  botData: Float32Array
): number | null {
  if (py <= 0.14) return null;

  const ox = px;
  const oy = py + EYE_HEIGHT;
  const oz = pz;
  const cosP = Math.cos(pitch);
  const dx = -Math.sin(yaw) * cosP;
  const dy = Math.sin(pitch);
  const dz = -Math.cos(yaw) * cosP;

  // Distancia mínima contra obstáculos sólidos del mundo y plataformas
  let worldMaxT = 135.0;
  if (dy < -1e-5 && oy > 0) {
    const tf = -oy / dy;
    if (tf > 0 && tf < worldMaxT) worldMaxT = tf;
  }

  const invDx = Math.abs(dx) > 1e-6 ? 1 / dx : 1e9;
  const invDy = Math.abs(dy) > 1e-6 ? 1 / dy : 1e9;
  const invDz = Math.abs(dz) > 1e-6 ? 1 / dz : 1e9;

  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    const tminX = Math.min((b.minX - ox) * invDx, (b.maxX - ox) * invDx);
    const tmaxX = Math.max((b.minX - ox) * invDx, (b.maxX - ox) * invDx);
    const tminY = Math.min((b.minY - oy) * invDy, (b.maxY - oy) * invDy);
    const tmaxY = Math.max((b.minY - oy) * invDy, (b.maxY - oy) * invDy);
    const tminZ = Math.min((b.minZ - oz) * invDz, (b.maxZ - oz) * invDz);
    const tmaxZ = Math.max((b.minZ - oz) * invDz, (b.maxZ - oz) * invDz);
    const tEnter = Math.max(tminX, tminY, tminZ);
    const tExit = Math.min(tmaxX, tmaxY, tmaxZ);
    if (tExit >= 0 && tEnter <= tExit && tEnter > 0.15 && tEnter < worldMaxT) {
      worldMaxT = tEnter;
    }
  }

  // Comprobar impacto contra losas planas elevadas (ej. 2ª planta / techo Metro)
  for (let i = 0; i < surfaces.length; i++) {
    const s = surfaces[i];
    if (s.slopeAxis !== 'flat' || Math.abs(dy) < 1e-5) continue;
    const tPlane = (s.yStart - oy) / dy;
    if (tPlane > 0.25 && tPlane < worldMaxT) {
      const hx = ox + dx * tPlane;
      const hz = oz + dz * tPlane;
      if (hx >= s.minX && hx <= s.maxX && hz >= s.minZ && hz <= s.maxZ) {
        worldMaxT = tPlane;
      }
    }
  }

  // Buscar el bot enemigo (team === 1) intersectado antes que el mundo
  let bestBotT = worldMaxT;
  let bestHitY = 0;
  let bestHorizDist = 0;
  let foundBot = false;

  for (let i = 0; i + 7 < botData.length; i += 8) {
    const team = Math.round(botData[i + 1]);
    const hpOrDead = botData[i + 7];
    if (team !== 1 || hpOrDead < 0) continue;

    const bx = botData[i + 2];
    const by = botData[i + 3];
    const bz = botData[i + 4];

    const checks: Array<[number, number]> = [
      [by + 1.56, 0.28],
      [by + 1.12, 0.42],
      [by + 0.65, 0.42],
    ];

    for (let c = 0; c < checks.length; c++) {
      const [cy, rad] = checks[c];
      const lx = ox - bx;
      const ly = oy - cy;
      const lz = oz - bz;
      const bCoef = lx * dx + ly * dy + lz * dz;
      const cCoef = lx * lx + ly * ly + lz * lz - rad * rad;
      const disc = bCoef * bCoef - cCoef;
      if (disc < 0) continue;
      const tHit = -bCoef - Math.sqrt(disc);
      if (tHit > 0.1 && tHit < bestBotT) {
        bestBotT = tHit;
        bestHitY = oy + dy * tHit;
        bestHorizDist = Math.hypot(bx - ox, bz - oz);
        foundBot = true;
      }
    }
  }

  if (!foundBot || bestHorizDist < 0.15) return null;
  return Math.max(-1.46, Math.min(1.46, Math.atan2(bestHitY - EYE_HEIGHT, bestHorizDist)));
}

/**
 * Resuelve colisión horizontal 2D simple para evitar atravesar postes/parapetos elevados
 * cuando el jugador ya está por encima del suelo.
 */
export function resolveElevatedParapetCollisions(
  colliders: readonly ColliderBox[],
  x: number,
  y: number,
  z: number
): { x: number; z: number } {
  let rx = x;
  let rz = z;
  const rSq = PLAYER_RADIUS * PLAYER_RADIUS;

  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (y + PLAYER_HEIGHT <= b.minY + 0.05 || y >= b.maxY - 0.05) {
      continue;
    }
    const cx = Math.max(b.minX, Math.min(b.maxX, rx));
    const cz = Math.max(b.minZ, Math.min(b.maxZ, rz));
    const dx = rx - cx;
    const dz = rz - cz;
    const distSq = dx * dx + dz * dz;
    if (distSq < rSq && distSq > 1e-6) {
      const d = Math.sqrt(distSq);
      const push = PLAYER_RADIUS - d;
      rx += (dx / d) * push;
      rz += (dz / d) * push;
    }
  }

  return {
    x: Math.max(-35.5, Math.min(35.5, rx)),
    z: Math.max(-35.5, Math.min(35.5, rz)),
  };
}
