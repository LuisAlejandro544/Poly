/**
 * Diseño geométrico y topológico unificado del mapa de Guerra de Trincheras (64 vs 64):
 * - Costa y mar al sur (+Z = +94..+145) con 6 lanchas de desembarco blindadas (Higgins LCVP).
 * - Punto E (Cuartel Anfibio Invasor, inexpugnable) junto a las lanchas.
 * - Líneas defensivas A1/A2, B1/B2, C1/C2 con trincheras excavadas (y = -0.92m), pasarelas
 *   de madera, parapetos de tierra/sacos de arena, búnkeres de hormigón y cráteres.
 * - Línea final D1/D2 en la aldea fortificada al norte (-Z = -74..-126) con 6 casas
 *   detalladas (acceso interior, ventanas, balcones superiores) como último bastión defensor.
 */

import type { ColliderBox, SectorId, SectorOwner, WalkableSurface } from './types';

export interface SectorDefinition {
  id: SectorId;
  label: string;
  subtitle: string;
  x: number;
  z: number;
  radius: number;
  initialOwner: SectorOwner;
  lockedUncapturable: boolean;
  isFinalStronghold: boolean;
}

export interface HigginsBoatSpec {
  id: string;
  x: number;
  z: number;
  yaw: number;
  length: number;
  width: number;
}

export interface TrenchSegmentSpec {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  floorY: number;
  parapetSides: Array<'n' | 's' | 'e' | 'w'>;
  rampEnds: Array<'n' | 's' | 'e' | 'w'>;
  tag: string;
}

export interface BunkerSpec {
  cx: number;
  cz: number;
  w: number;
  d: number;
  h: number;
  doorSide: 'n' | 's';
  roofRamp: boolean;
  tag: string;
}

export interface VillageHouseSpec {
  id: string;
  cx: number;
  cz: number;
  w: number;
  d: number;
  wallH: number;
  twoStory: boolean;
  doorSide: 'n' | 's';
  roofTint: number;
}

export const TRINCHERAS_BOUNDS = {
  minX: -124,
  maxX: 124,
  minZ: -136,
  maxZ: 128,
} as const;

export const TRINCHERAS_SECTORS: readonly SectorDefinition[] = [
  {
    id: 'E',
    label: 'E · Flota Anfibia',
    subtitle: 'Desembarco Lanchas Higgins (No capturable)',
    x: 0,
    z: 112,
    radius: 18,
    initialOwner: 'invader',
    lockedUncapturable: true,
    isFinalStronghold: false,
  },
  {
    id: 'A1',
    label: 'A1',
    subtitle: 'Trinchera Costera Oeste',
    x: -54,
    z: 62,
    radius: 15,
    initialOwner: 'defender',
    lockedUncapturable: false,
    isFinalStronghold: false,
  },
  {
    id: 'A2',
    label: 'A2',
    subtitle: 'Trinchera Costera Este',
    x: 54,
    z: 62,
    radius: 15,
    initialOwner: 'defender',
    lockedUncapturable: false,
    isFinalStronghold: false,
  },
  {
    id: 'B1',
    label: 'B1',
    subtitle: 'Búnker Central Oeste',
    x: -60,
    z: 12,
    radius: 15,
    initialOwner: 'defender',
    lockedUncapturable: false,
    isFinalStronghold: false,
  },
  {
    id: 'B2',
    label: 'B2',
    subtitle: 'Búnker Central Este',
    x: 60,
    z: 12,
    radius: 15,
    initialOwner: 'defender',
    lockedUncapturable: false,
    isFinalStronghold: false,
  },
  {
    id: 'C1',
    label: 'C1',
    subtitle: 'Reserva Norte Oeste',
    x: -56,
    z: -40,
    radius: 15,
    initialOwner: 'defender',
    lockedUncapturable: false,
    isFinalStronghold: false,
  },
  {
    id: 'C2',
    label: 'C2',
    subtitle: 'Reserva Norte Este',
    x: 56,
    z: -40,
    radius: 15,
    initialOwner: 'defender',
    lockedUncapturable: false,
    isFinalStronghold: false,
  },
  {
    id: 'D1',
    label: 'D1',
    subtitle: 'Aldea Oeste · Último Bastión',
    x: -52,
    z: -94,
    radius: 16,
    initialOwner: 'defender',
    lockedUncapturable: false,
    isFinalStronghold: true,
  },
  {
    id: 'D2',
    label: 'D2',
    subtitle: 'Aldea Este · Último Bastión',
    x: 52,
    z: -94,
    radius: 16,
    initialOwner: 'defender',
    lockedUncapturable: false,
    isFinalStronghold: true,
  },
];

export const HIGGINS_LANDING_CRAFT: readonly HigginsBoatSpec[] = [
  { id: 'Higgins_0', x: -78, z: 112, yaw: 0, length: 11.2, width: 3.8 },
  { id: 'Higgins_1', x: -46, z: 111, yaw: 0, length: 11.2, width: 3.8 },
  { id: 'Higgins_2', x: -16, z: 110, yaw: 0, length: 11.2, width: 3.8 },
  { id: 'Higgins_3', x: 16, z: 110, yaw: 0, length: 11.2, width: 3.8 },
  { id: 'Higgins_4', x: 46, z: 111, yaw: 0, length: 11.2, width: 3.8 },
  { id: 'Higgins_5', x: 78, z: 112, yaw: 0, length: 11.2, width: 3.8 },
];

export const TRENCH_SEGMENTS: readonly TrenchSegmentSpec[] = [
  // Línea costera A (primera línea zig-zag frente a la playa)
  { minX: -94, maxX: -24, minZ: 59, maxZ: 63.2, floorY: -0.92, parapetSides: ['s'], rampEnds: ['e', 'w'], tag: 'trench_a1' },
  { minX: -24, maxX: 24, minZ: 64, maxZ: 68.2, floorY: -0.92, parapetSides: ['s'], rampEnds: ['e', 'w'], tag: 'trench_a_mid' },
  { minX: 24, maxX: 94, minZ: 59, maxZ: 63.2, floorY: -0.92, parapetSides: ['s'], rampEnds: ['e', 'w'], tag: 'trench_a2' },

  // Trincheras de comunicación Norte-Sur (A -> B -> C)
  { minX: -56.2, maxX: -52.0, minZ: 15, maxZ: 59, floorY: -0.92, parapetSides: ['w'], rampEnds: ['n', 's'], tag: 'trench_comm_w1' },
  { minX: 52.0, maxX: 56.2, minZ: 15, maxZ: 59, floorY: -0.92, parapetSides: ['e'], rampEnds: ['n', 's'], tag: 'trench_comm_e1' },
  { minX: -2.1, maxX: 2.1, minZ: -36, maxZ: 64, floorY: -0.92, parapetSides: [], rampEnds: ['n', 's'], tag: 'trench_comm_center' },

  // Línea B central (Tierra de nadie)
  { minX: -92, maxX: -14, minZ: 10.5, maxZ: 14.7, floorY: -0.92, parapetSides: ['s'], rampEnds: ['e', 'w'], tag: 'trench_b1' },
  { minX: 14, maxX: 92, minZ: 10.5, maxZ: 14.7, floorY: -0.92, parapetSides: ['s'], rampEnds: ['e', 'w'], tag: 'trench_b2' },

  // Comunicación B -> C
  { minX: -58.2, maxX: -54.0, minZ: -38, maxZ: 10.5, floorY: -0.92, parapetSides: ['w'], rampEnds: ['n', 's'], tag: 'trench_comm_w2' },
  { minX: 54.0, maxX: 58.2, minZ: -38, maxZ: 10.5, floorY: -0.92, parapetSides: ['e'], rampEnds: ['n', 's'], tag: 'trench_comm_e2' },

  // Línea C de reserva
  { minX: -94, maxX: -18, minZ: -42.5, maxZ: -38.3, floorY: -0.92, parapetSides: ['s'], rampEnds: ['e', 'w'], tag: 'trench_c1' },
  { minX: 18, maxX: 94, minZ: -42.5, maxZ: -38.3, floorY: -0.92, parapetSides: ['s'], rampEnds: ['e', 'w'], tag: 'trench_c2' },
];

export const BUNKER_CASEMATES: readonly BunkerSpec[] = [
  { cx: -76, cz: 74, w: 9.0, d: 6.4, h: 2.9, doorSide: 'n', roofRamp: true, tag: 'bunker_a1' },
  { cx: 76, cz: 74, w: 9.0, d: 6.4, h: 2.9, doorSide: 'n', roofRamp: true, tag: 'bunker_a2' },
  { cx: 0, cz: 46, w: 10.0, d: 7.0, h: 3.0, doorSide: 'n', roofRamp: true, tag: 'bunker_mid_s' },
  { cx: -32, cz: 22, w: 8.4, d: 6.2, h: 2.9, doorSide: 'n', roofRamp: true, tag: 'bunker_b1' },
  { cx: 32, cz: 22, w: 8.4, d: 6.2, h: 2.9, doorSide: 'n', roofRamp: true, tag: 'bunker_b2' },
  { cx: -28, cz: -28, w: 8.4, d: 6.2, h: 2.9, doorSide: 'n', roofRamp: false, tag: 'bunker_c1' },
  { cx: 28, cz: -28, w: 8.4, d: 6.2, h: 2.9, doorSide: 'n', roofRamp: false, tag: 'bunker_c2' },
];

export const VILLAGE_HOUSES: readonly VillageHouseSpec[] = [
  { id: 'house_d1_west', cx: -78, cz: -92, w: 11.5, d: 10.0, wallH: 3.6, twoStory: true, doorSide: 's', roofTint: 0x7c3e2b },
  { id: 'house_d1_main', cx: -48, cz: -108, w: 13.0, d: 10.5, wallH: 3.8, twoStory: true, doorSide: 's', roofTint: 0x6b3a2c },
  { id: 'house_center_north', cx: 0, cz: -112, w: 14.0, d: 11.0, wallH: 4.0, twoStory: true, doorSide: 's', roofTint: 0x525861 },
  { id: 'house_c_outpost_w', cx: -36, cz: -66, w: 9.6, d: 8.6, wallH: 3.4, twoStory: false, doorSide: 'n', roofTint: 0x724531 },
  { id: 'house_c_outpost_e', cx: 36, cz: -66, w: 9.6, d: 8.6, wallH: 3.4, twoStory: false, doorSide: 'n', roofTint: 0x6c4230 },
  { id: 'house_d2_main', cx: 48, cz: -108, w: 13.0, d: 10.5, wallH: 3.8, twoStory: true, doorSide: 's', roofTint: 0x7a3f2a },
  { id: 'house_d2_east', cx: 78, cz: -92, w: 11.5, d: 10.0, wallH: 3.6, twoStory: true, doorSide: 's', roofTint: 0x5c524a },
];

export const SANDBAG_BARRICADES: ReadonlyArray<{
  cx: number;
  cz: number;
  w: number;
  d: number;
  h: number;
  tag: string;
}> = [
  { cx: -38, cz: 82, w: 7.0, d: 1.2, h: 1.15, tag: 'sandbag_beach_w' },
  { cx: 0, cz: 80, w: 8.5, d: 1.2, h: 1.15, tag: 'sandbag_beach_c' },
  { cx: 38, cz: 82, w: 7.0, d: 1.2, h: 1.15, tag: 'sandbag_beach_e' },
  { cx: -24, cz: 40, w: 6.4, d: 1.2, h: 1.15, tag: 'sandbag_mid_w' },
  { cx: 24, cz: 40, w: 6.4, d: 1.2, h: 1.15, tag: 'sandbag_mid_e' },
  { cx: -64, cz: -12, w: 6.8, d: 1.2, h: 1.15, tag: 'sandbag_nml_w' },
  { cx: 64, cz: -12, w: 6.8, d: 1.2, h: 1.15, tag: 'sandbag_nml_e' },
  { cx: -18, cz: -84, w: 7.6, d: 1.2, h: 1.18, tag: 'sandbag_vil_w' },
  { cx: 18, cz: -84, w: 7.6, d: 1.2, h: 1.18, tag: 'sandbag_vil_e' },
];

export function buildTrincherasColliders(): ColliderBox[] {
  const boxes: ColliderBox[] = [];

  // 1. Parapetos sólidos bajos frente a trincheras (permiten asomarse o saltar, detienen proyectiles bajos)
  for (const t of TRENCH_SEGMENTS) {
    if (t.parapetSides.includes('s')) {
      boxes.push({
        minX: t.minX + 1.5,
        maxX: t.maxX - 1.5,
        minY: -0.2,
        maxY: 0.78,
        minZ: t.maxZ + 0.1,
        maxZ: t.maxZ + 1.05,
        tag: `${t.tag}_parapet_s`,
      });
    }
    if (t.parapetSides.includes('w')) {
      boxes.push({
        minX: t.minX - 1.05,
        maxX: t.minX - 0.1,
        minY: -0.2,
        maxY: 0.72,
        minZ: t.minZ + 1.5,
        maxZ: t.maxZ - 1.5,
        tag: `${t.tag}_parapet_w`,
      });
    }
    if (t.parapetSides.includes('e')) {
      boxes.push({
        minX: t.maxX + 0.1,
        maxX: t.maxX + 1.05,
        minY: -0.2,
        maxY: 0.72,
        minZ: t.minZ + 1.5,
        maxZ: t.maxZ - 1.5,
        tag: `${t.tag}_parapet_e`,
      });
    }
  }

  // 2. Búnkeres de hormigón (muros laterales + frontal con abertura tronera + trasero con puerta)
  for (const b of BUNKER_CASEMATES) {
    const x0 = b.cx - b.w / 2;
    const x1 = b.cx + b.w / 2;
    const z0 = b.cz - b.d / 2;
    const z1 = b.cz + b.d / 2;
    const wallT = 0.75;
    // Muros laterales
    boxes.push({ minX: x0, maxX: x0 + wallT, minY: 0, maxY: b.h, minZ: z0, maxZ: z1, tag: `${b.tag}_w` });
    boxes.push({ minX: x1 - wallT, maxX: x1, minY: 0, maxY: b.h, minZ: z0, maxZ: z1, tag: `${b.tag}_e` });
    // Muro sur (con tronera central para disparar hacia el mar)
    boxes.push({ minX: x0, maxX: x1, minY: 0, maxY: 1.05, minZ: z1 - wallT, maxZ: z1, tag: `${b.tag}_s_low` });
    boxes.push({ minX: x0, maxX: x1, minY: 2.05, maxY: b.h, minZ: z1 - wallT, maxZ: z1, tag: `${b.tag}_s_top` });
    // Muro norte (puerta central de 2.4m abierta)
    const doorHalf = 1.25;
    boxes.push({ minX: x0, maxX: b.cx - doorHalf, minY: 0, maxY: b.h, minZ: z0, maxZ: z0 + wallT, tag: `${b.tag}_n_l` });
    boxes.push({ minX: b.cx + doorHalf, maxX: x1, minY: 0, maxY: b.h, minZ: z0, maxZ: z0 + wallT, tag: `${b.tag}_n_r` });
    // Losa de techo del búnker
    boxes.push({ minX: x0 - 0.25, maxX: x1 + 0.25, minY: b.h - 0.35, maxY: b.h + 0.18, minZ: z0 - 0.25, maxZ: z1 + 0.25, tag: `${b.tag}_roof` });
  }

  // 3. Casas detalladas de la aldea (con puertas y ventanas abiertas practicables)
  for (const h of VILLAGE_HOUSES) {
    const x0 = h.cx - h.w / 2;
    const x1 = h.cx + h.w / 2;
    const z0 = h.cz - h.d / 2;
    const z1 = h.cz + h.d / 2;
    const t = 0.48;
    const doorHalf = 1.25;
    // Muro Norte y Sur con puerta central
    for (const [side, sz0, sz1] of [['n', z0, z0 + t], ['s', z1 - t, z1]] as const) {
      boxes.push({ minX: x0, maxX: h.cx - doorHalf, minY: 0, maxY: h.wallH, minZ: sz0, maxZ: sz1, tag: `${h.id}_${side}_l` });
      boxes.push({ minX: h.cx + doorHalf, maxX: x1, minY: 0, maxY: h.wallH, minZ: sz0, maxZ: sz1, tag: `${h.id}_${side}_r` });
      boxes.push({ minX: h.cx - doorHalf, maxX: h.cx + doorHalf, minY: 2.35, maxY: h.wallH, minZ: sz0, maxZ: sz1, tag: `${h.id}_${side}_lintel` });
    }
    // Muros laterales Este y Oeste con antepecho de ventana (1.0m)
    for (const [side, sx0, sx1] of [['w', x0, x0 + t], ['e', x1 - t, x1]] as const) {
      boxes.push({ minX: sx0, maxX: sx1, minY: 0, maxY: h.wallH, minZ: z0, maxZ: h.cz - 1.4, tag: `${h.id}_${side}_1` });
      boxes.push({ minX: sx0, maxX: sx1, minY: 0, maxY: 1.02, minZ: h.cz - 1.4, maxZ: h.cz + 1.4, tag: `${h.id}_${side}_sill` });
      boxes.push({ minX: sx0, maxX: sx1, minY: 2.35, maxY: h.wallH, minZ: h.cz - 1.4, maxZ: h.cz + 1.4, tag: `${h.id}_${side}_top` });
      boxes.push({ minX: sx0, maxX: sx1, minY: 0, maxY: h.wallH, minZ: h.cz + 1.4, maxZ: z1, tag: `${h.id}_${side}_2` });
    }
  }

  // 4. Sacos de arena y obstáculos costeros
  for (const sb of SANDBAG_BARRICADES) {
    boxes.push({
      minX: sb.cx - sb.w / 2,
      maxX: sb.cx + sb.w / 2,
      minY: 0,
      maxY: sb.h,
      minZ: sb.cz - sb.d / 2,
      maxZ: sb.cz + sb.d / 2,
      tag: sb.tag,
    });
  }

  // 5. Paredes laterales de las lanchas Higgins (las rampas frontales permiten desembarcar hacia -Z)
  for (const craft of HIGGINS_LANDING_CRAFT) {
    const hw = craft.width / 2;
    const hl = craft.length / 2;
    boxes.push({
      minX: craft.x - hw,
      maxX: craft.x - hw + 0.35,
      minY: -0.2,
      maxY: 1.55,
      minZ: craft.z - hl + 1.0,
      maxZ: craft.z + hl,
      tag: `${craft.id}_port`,
    });
    boxes.push({
      minX: craft.x + hw - 0.35,
      maxX: craft.x + hw,
      minY: -0.2,
      maxY: 1.55,
      minZ: craft.z - hl + 1.0,
      maxZ: craft.z + hl,
      tag: `${craft.id}_starboard`,
    });
    boxes.push({
      minX: craft.x - hw,
      maxX: craft.x + hw,
      minY: -0.2,
      maxY: 1.9,
      minZ: craft.z + hl - 1.5,
      maxZ: craft.z + hl,
      tag: `${craft.id}_stern`,
    });
  }

  // 6. Límites perimetrales del campo de batalla
  boxes.push({ minX: TRINCHERAS_BOUNDS.minX - 2, maxX: TRINCHERAS_BOUNDS.minX, minY: -2, maxY: 8, minZ: TRINCHERAS_BOUNDS.minZ, maxZ: TRINCHERAS_BOUNDS.maxZ, tag: 'bound_w' });
  boxes.push({ minX: TRINCHERAS_BOUNDS.maxX, maxX: TRINCHERAS_BOUNDS.maxX + 2, minY: -2, maxY: 8, minZ: TRINCHERAS_BOUNDS.minZ, maxZ: TRINCHERAS_BOUNDS.maxZ, tag: 'bound_e' });
  boxes.push({ minX: TRINCHERAS_BOUNDS.minX, maxX: TRINCHERAS_BOUNDS.maxX, minY: -2, maxY: 8, minZ: TRINCHERAS_BOUNDS.minZ - 2, maxZ: TRINCHERAS_BOUNDS.minZ, tag: 'bound_n' });
  boxes.push({ minX: TRINCHERAS_BOUNDS.minX, maxX: TRINCHERAS_BOUNDS.maxX, minY: -2, maxY: 8, minZ: TRINCHERAS_BOUNDS.maxZ, maxZ: TRINCHERAS_BOUNDS.maxZ + 2, tag: 'bound_s' });

  return boxes;
}

export function buildTrincherasSurfaces(): WalkableSurface[] {
  const surfaces: WalkableSurface[] = [];

  // Rampa natural de playa (+108m hacia +78m)
  surfaces.push({
    minX: -124,
    maxX: 124,
    minZ: 78,
    maxZ: 118,
    yStart: 0.0,
    yEnd: -0.35,
    slopeAxis: 'z',
    thickness: 1.5,
    tag: 'beach_slope',
  });

  // Lanchas Higgins: cubierta + rampa delantera
  for (const craft of HIGGINS_LANDING_CRAFT) {
    surfaces.push({
      minX: craft.x - craft.width / 2 + 0.3,
      maxX: craft.x + craft.width / 2 - 0.3,
      minZ: craft.z - craft.length / 2,
      maxZ: craft.z + craft.length / 2 - 1.4,
      yStart: 0.12,
      yEnd: 0.12,
      slopeAxis: 'flat',
      thickness: 0.5,
      tag: `${craft.id}_deck`,
    });
    surfaces.push({
      minX: craft.x - craft.width / 2 + 0.35,
      maxX: craft.x + craft.width / 2 - 0.35,
      minZ: craft.z - craft.length / 2 - 3.6,
      maxZ: craft.z - craft.length / 2,
      yStart: -0.28,
      yEnd: 0.12,
      slopeAxis: 'z',
      thickness: 0.3,
      tag: `${craft.id}_ramp`,
    });
  }

  // Techos y rampas de búnkeres
  for (const b of BUNKER_CASEMATES) {
    if (b.roofRamp) {
      surfaces.push({
        minX: b.cx - b.w / 2,
        maxX: b.cx + b.w / 2,
        minZ: b.cz - b.d / 2,
        maxZ: b.cz + b.d / 2,
        yStart: b.h + 0.18,
        yEnd: b.h + 0.18,
        slopeAxis: 'flat',
        thickness: 0.45,
        tag: `${b.tag}_roof_walk`,
      });
      surfaces.push({
        minX: b.cx - b.w / 2 - 4.2,
        maxX: b.cx - b.w / 2,
        minZ: b.cz - 1.6,
        maxZ: b.cz + 1.6,
        yStart: 0.0,
        yEnd: b.h + 0.18,
        slopeAxis: 'x',
        thickness: 0.35,
        tag: `${b.tag}_roof_ramp`,
      });
    }
  }

  // Pisos de casas y terrazas superiores de casas de 2 plantas
  for (const h of VILLAGE_HOUSES) {
    surfaces.push({
      minX: h.cx - h.w / 2 + 0.2,
      maxX: h.cx + h.w / 2 - 0.2,
      minZ: h.cz - h.d / 2 + 0.2,
      maxZ: h.cz + h.d / 2 - 0.2,
      yStart: 0.12,
      yEnd: 0.12,
      slopeAxis: 'flat',
      thickness: 0.35,
      tag: `${h.id}_floor`,
    });
    if (h.twoStory) {
      const upperY = 2.65;
      // Galería / balcón defensivo exterior en lado sur mirando hacia las trincheras
      surfaces.push({
        minX: h.cx - h.w / 2 + 0.5,
        maxX: h.cx + h.w / 2 - 0.5,
        minZ: h.cz + h.d / 2,
        maxZ: h.cz + h.d / 2 + 2.4,
        yStart: upperY,
        yEnd: upperY,
        slopeAxis: 'flat',
        thickness: 0.25,
        tag: `${h.id}_balcony`,
      });
      surfaces.push({
        minX: h.cx + h.w / 2,
        maxX: h.cx + h.w / 2 + 2.2,
        minZ: h.cz - 1.5,
        maxZ: h.cz + h.d / 2 + 1.2,
        yStart: upperY,
        yEnd: 0.0,
        slopeAxis: 'z',
        thickness: 0.25,
        tag: `${h.id}_stair_ramp`,
      });
    }
  }

  return surfaces;
}

/**
 * Calcula la elevación base del terreno (incluyendo trincheras excavadas a -0.92m
 * con rampas suaves de entrada/salida y playa inclinada).
 */
export function sampleTrenchGroundY(x: number, z: number): number {
  for (let i = 0; i < TRENCH_SEGMENTS.length; i++) {
    const t = TRENCH_SEGMENTS[i];
    if (x >= t.minX && x <= t.maxX && z >= t.minZ && z <= t.maxZ) {
      const rampDist = 2.6;
      let y = t.floorY;
      if (t.rampEnds.includes('w') && x - t.minX < rampDist) {
        const k = 1 - Math.max(0, Math.min(1, (x - t.minX) / rampDist));
        y = Math.max(y, t.floorY * (1 - k));
      }
      if (t.rampEnds.includes('e') && t.maxX - x < rampDist) {
        const k = 1 - Math.max(0, Math.min(1, (t.maxX - x) / rampDist));
        y = Math.max(y, t.floorY * (1 - k));
      }
      if (t.rampEnds.includes('n') && z - t.minZ < rampDist) {
        const k = 1 - Math.max(0, Math.min(1, (z - t.minZ) / rampDist));
        y = Math.max(y, t.floorY * (1 - k));
      }
      if (t.rampEnds.includes('s') && t.maxZ - z < rampDist) {
        const k = 1 - Math.max(0, Math.min(1, (t.maxZ - z) / rampDist));
        y = Math.max(y, t.floorY * (1 - k));
      }
      return y;
    }
  }

  // Playa suavemente inclinada desde Z = 78 (0m) hacia Z = 118 (-0.35m)
  if (z > 78) {
    const k = Math.max(0, Math.min(1, (z - 78) / 40));
    return -0.35 * k;
  }

  return 0.0;
}

export const TRINCHERAS_COLLIDERS: ColliderBox[] = buildTrincherasColliders();
export const TRINCHERAS_SURFACES: WalkableSurface[] = buildTrincherasSurfaces();
