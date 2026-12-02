/**
 * Constructor modular de destrucción urbana avanzada y estructuras escalables para Metropolitano.
 *
 * Lógica y propósito:
 * - Añade cráteres de impacto con asfalto fracturado y hollín, losas colapsadas, vigas de acero
 *   retorcidas, postes abatidos, bidones calcinados y montones de escombros para reforzar el aspecto
 *   de zona de combate destruida.
 * - Construye rampas de hormigón colapsado hacia el techo del Metro Central, pasarelas tácticas
 *   elevadas (2.65m) con acceso por rampa, escaleras interiores hacia la 2ª planta de los 4 edificios
 *   (3.60m) y cajas militares escalables, devolviendo sus `WalkableSurface[]` sincronizadas.
 */

import * as THREE from 'three';
import type { ColliderBox, WalkableSurface } from '../types';
import { getSharedPbrTextures } from './pbrMaterialEnhancer';

export interface MapDestructionBuildResult {
  walkableSurfaces: WalkableSurface[];
  elevatedColliders: ColliderBox[];
}

function addStaticMesh(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  castShadow = true
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  parent.add(mesh);
  return mesh;
}

/**
 * Construye una rampa rectangular inclinada continua entre (x1..x2, z1..z2) desde yStart hasta yEnd
 * y registra automáticamente su `WalkableSurface` para el controlador vertical.
 */
function addClimbableRamp(
  parent: THREE.Object3D,
  surfaces: WalkableSurface[],
  material: THREE.Material,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  yStart: number,
  yEnd: number,
  slopeAxis: 'x' | 'z',
  thickness = 0.28,
  tag = 'ramp'
): void {
  const width = maxX - minX;
  const depth = maxZ - minZ;
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const cy = (yStart + yEnd) * 0.5 - thickness * 0.45;
  const rise = yEnd - yStart;
  const run = slopeAxis === 'x' ? width : depth;
  const length = Math.hypot(run, rise);
  const angle = Math.atan2(rise, run);

  const geo =
    slopeAxis === 'x'
      ? new THREE.BoxGeometry(length, thickness, depth)
      : new THREE.BoxGeometry(width, thickness, length);

  const rx = slopeAxis === 'z' ? -angle : 0;
  const rz = slopeAxis === 'x' ? angle : 0;

  addStaticMesh(parent, geo, material, cx, cy, cz, rx, 0, rz, true);
  surfaces.push({
    minX,
    maxX,
    minZ,
    maxZ,
    yStart,
    yEnd,
    slopeAxis,
    thickness: thickness + 0.15,
    tag,
  });
}

/**
 * Agrega una plataforma plana escalable con su malla visual y descriptor `WalkableSurface`.
 */
function addWalkablePlatform(
  parent: THREE.Object3D,
  surfaces: WalkableSurface[],
  material: THREE.Material,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  topY: number,
  thickness = 0.26,
  tag = 'catwalk'
): void {
  const w = maxX - minX;
  const d = maxZ - minZ;
  const geo = new THREE.BoxGeometry(w, thickness, d);
  addStaticMesh(
    parent,
    geo,
    material,
    (minX + maxX) * 0.5,
    topY - thickness * 0.5,
    (minZ + maxZ) * 0.5,
    0,
    0,
    0,
    true
  );
  surfaces.push({
    minX,
    maxX,
    minZ,
    maxZ,
    yStart: topY,
    yEnd: topY,
    slopeAxis: 'flat',
    thickness: thickness + 0.12,
    tag,
  });
}

/**
 * Añade escombros, cráteres, vigas dobladas, pasarelas, rampas hacia segundas plantas
 * y acceso al techo del Metro Central dentro de `mapRoot`.
 */
export function buildMapDestructionAndClimb(
  mapRoot: THREE.Object3D,
  maxAnisotropy: number
): MapDestructionBuildResult {
  const tex = getSharedPbrTextures(maxAnisotropy);
  const group = new THREE.Group();
  group.name = 'MetroDestructionAndClimb';
  mapRoot.add(group);

  const walkableSurfaces: WalkableSurface[] = [];
  const elevatedColliders: ColliderBox[] = [];

  // Materiales PBR compartidos que reaccionan al cielo e iluminan sombras
  const matConcreteSlab = new THREE.MeshStandardMaterial({
    color: 0x8f8a82,
    map: tex.concrete,
    metalness: 0.05,
    roughness: 0.87,
    envMapIntensity: 0.8,
  });
  const matRubbleDark = new THREE.MeshStandardMaterial({
    color: 0x5c5853,
    map: tex.concrete,
    metalness: 0.04,
    roughness: 0.92,
    envMapIntensity: 0.65,
  });
  const matRustedSteel = new THREE.MeshStandardMaterial({
    color: 0x6b3f2b,
    map: tex.brushedSteel,
    metalness: 0.72,
    roughness: 0.48,
    envMapIntensity: 1.25,
  });
  const matSteelDeck = new THREE.MeshStandardMaterial({
    color: 0x4b5563,
    map: tex.brushedSteel,
    metalness: 0.68,
    roughness: 0.46,
    envMapIntensity: 1.2,
  });
  const matWoodCrate = new THREE.MeshStandardMaterial({
    color: 0x8b673c,
    map: tex.sandbag,
    metalness: 0.02,
    roughness: 0.86,
    envMapIntensity: 0.72,
  });
  const matScorchCrater = new THREE.MeshStandardMaterial({
    color: 0x1a1c20,
    map: tex.asphalt,
    metalness: 0.04,
    roughness: 0.96,
    envMapIntensity: 0.4,
  });
  const matHazardAmber = new THREE.MeshStandardMaterial({
    color: 0xd99b26,
    map: tex.concrete,
    metalness: 0.1,
    roughness: 0.74,
    envMapIntensity: 0.85,
  });

  // =========================================================================
  // 1. TECHO DEL PABELLÓN METRO CENTRAL + RAMPA DE LOSA COLAPSADA (y: 0 -> 3.65..5.10m)
  // =========================================================================
  // Superficie escalable sobre el techo inclinado existente del Metro (-5.5..5.5, -4.1..4.1)
  walkableSurfaces.push({
    minX: -5.55,
    maxX: 5.55,
    minZ: -4.15,
    maxZ: 4.15,
    yStart: 3.65,
    yEnd: 5.12,
    slopeAxis: 'x',
    thickness: 0.7,
    tag: 'metro_roof',
  });

  // Rampa ancha de losa colapsada desde el flanco oeste (-11.6 -> -5.2) hasta el borde bajo del Metro
  addClimbableRamp(
    group,
    walkableSurfaces,
    matConcreteSlab,
    -11.6,
    -5.1,
    -2.1,
    2.1,
    0.05,
    3.68,
    'x',
    0.34,
    'metro_ramp'
  );
  // Escombros de apoyo bajo la losa colapsada del Metro
  addStaticMesh(group, new THREE.BoxGeometry(2.4, 1.5, 3.6), matRubbleDark, -7.2, 0.75, 0, 0.05, 0.12, -0.06);
  addStaticMesh(group, new THREE.BoxGeometry(1.6, 0.9, 2.8), matRubbleDark, -9.2, 0.45, 0.4, -0.08, -0.2, 0.04);

  // =========================================================================
  // 2. DOS PASARELAS TÁCTICAS ELEVADAS (y = 2.65m) CON RAMPAS DE ACCESO
  // =========================================================================
  const catwalks: Array<{
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    rampMinZ: number;
    rampMaxZ: number;
    rampStartY: number;
    rampEndY: number;
  }> = [
    // Pasarela Oeste (acceso por rampa desde el Norte)
    {
      minX: -15.5,
      maxX: -13.4,
      minZ: -7.5,
      maxZ: 7.5,
      rampMinZ: -13.2,
      rampMaxZ: -7.5,
      rampStartY: 0.04,
      rampEndY: 2.65,
    },
    // Pasarela Este (acceso por rampa desde el Sur)
    {
      minX: 13.4,
      maxX: 15.5,
      minZ: -7.5,
      maxZ: 7.5,
      rampMinZ: 7.5,
      rampMaxZ: 13.2,
      rampStartY: 2.65,
      rampEndY: 0.04,
    },
  ];

  for (const cw of catwalks) {
    addWalkablePlatform(
      group,
      walkableSurfaces,
      matSteelDeck,
      cw.minX,
      cw.maxX,
      cw.minZ,
      cw.maxZ,
      2.65,
      0.24,
      'tactical_catwalk'
    );
    addClimbableRamp(
      group,
      walkableSurfaces,
      matSteelDeck,
      cw.minX,
      cw.maxX,
      cw.rampMinZ,
      cw.rampMaxZ,
      cw.rampStartY,
      cw.rampEndY,
      'z',
      0.22,
      'catwalk_ramp'
    );

    // Vigas de soporte verticales metálicas oxidadas en esquinas de pasarela
    const postGeo = new THREE.BoxGeometry(0.22, 2.65, 0.22);
    for (const px of [cw.minX + 0.14, cw.maxX - 0.14]) {
      for (const pz of [cw.minZ + 0.2, 0, cw.maxZ - 0.2]) {
        addStaticMesh(group, postGeo, matRustedSteel, px, 1.32, pz);
      }
    }

    // Parapeto bajo metálico de cobertura en el borde hacia la avenida
    const railX = cw.minX < 0 ? cw.maxX - 0.1 : cw.minX + 0.1;
    addStaticMesh(
      group,
      new THREE.BoxGeometry(0.16, 0.72, 13.2),
      matRustedSteel,
      railX,
      2.65 + 0.36,
      0
    );
    // Franja amarilla de precaución en extremo de plataforma
    addStaticMesh(
      group,
      new THREE.BoxGeometry(0.18, 0.14, 14.8),
      matHazardAmber,
      railX,
      2.62,
      0
    );
  }

  // =========================================================================
  // 3. SEGUNDAS PLANTAS Y RAMPAS INTERIORES DE LOS 4 EDIFICIOS DESTRUIDOS (y = 3.60m)
  // =========================================================================
  const buildings = [
    { cx: -22.0, cz: -14.0 },
    { cx: 22.0, cz: -14.0 },
    { cx: -22.0, cz: 14.0 },
    { cx: 22.0, cz: 14.0 },
  ];

  for (const b of buildings) {
    // Losa de 2ª planta existente en metropolitano.glb: centro X = cx - 1.54, ancho = 7.92, Z = cz ± 6.0, altura = 3.60 + 0.175
    walkableSurfaces.push({
      minX: b.cx - 5.5,
      maxX: b.cx + 2.42,
      minZ: b.cz - 6.0,
      maxZ: b.cz + 6.0,
      yStart: 3.78,
      yEnd: 3.78,
      slopeAxis: 'flat',
      thickness: 0.42,
      tag: 'building_floor2',
    });

    // Rampa de acero/escombros en la crujía abierta derecha del edificio (pie junto a la puerta en z = cz - 0.4)
    addClimbableRamp(
      group,
      walkableSurfaces,
      matSteelDeck,
      b.cx + 2.45,
      b.cx + 4.85,
      b.cz - 0.4,
      b.cz + 4.6,
      0.05,
      3.78,
      'z',
      0.24,
      'building_stair_ramp'
    );
    // Descansillo superior conectando la rampa con la losa de la 2ª planta
    addWalkablePlatform(
      group,
      walkableSurfaces,
      matConcreteSlab,
      b.cx + 2.1,
      b.cx + 4.9,
      b.cz + 4.5,
      b.cz + 5.7,
      3.78,
      0.26,
      'building_floor2_landing'
    );

    // Vigas caídas / escombros destrozados alrededor de cada edificio
    const sideSign = b.cx < 0 ? 1 : -1;
    addStaticMesh(
      group,
      new THREE.BoxGeometry(2.6, 0.35, 1.4),
      matConcreteSlab,
      b.cx + sideSign * 6.1,
      0.25,
      b.cz - 4.2,
      0.14,
      0.32,
      -0.18
    );
    addStaticMesh(
      group,
      new THREE.BoxGeometry(0.16, 2.4, 0.16),
      matRustedSteel,
      b.cx + sideSign * 5.2,
      4.5,
      b.cz + 4.8,
      0.42,
      0.2,
      sideSign * 0.55
    );
  }

  // =========================================================================
  // 4. CAJAS TÁCTICAS ESCALABLES Y MONTONES DE ESCOMBROS (Subida por saltos)
  // =========================================================================
  const crateClusters = [
    { x: -7.8, z: 16.5, yaw: 0.15 },
    { x: 7.8, z: -16.5, yaw: -0.2 },
    { x: -11.4, z: 17.8, yaw: 0.05 }, // Junto al contenedor rojo suroeste
    { x: 11.4, z: -17.8, yaw: -0.05 }, // Junto al contenedor oliva noreste
  ];
  const crateGeoLow = new THREE.BoxGeometry(1.5, 0.54, 1.5);
  const crateGeoTop = new THREE.BoxGeometry(1.1, 0.56, 1.1);

  for (const c of crateClusters) {
    addStaticMesh(group, crateGeoLow, matWoodCrate, c.x, 0.27, c.z, 0, c.yaw, 0);
    addStaticMesh(group, crateGeoTop, matWoodCrate, c.x + 0.12, 0.54 + 0.28, c.z, 0, -c.yaw, 0);

    walkableSurfaces.push({
      minX: c.x - 0.78,
      maxX: c.x + 0.78,
      minZ: c.z - 0.78,
      maxZ: c.z + 0.78,
      yStart: 0.54,
      yEnd: 0.54,
      slopeAxis: 'flat',
      thickness: 0.54,
      tag: 'crate_step',
    });
    walkableSurfaces.push({
      minX: c.x + 0.12 - 0.58,
      maxX: c.x + 0.12 + 0.58,
      minZ: c.z - 0.58,
      maxZ: c.z + 0.58,
      yStart: 1.1,
      yEnd: 1.1,
      slopeAxis: 'flat',
      thickness: 0.56,
      tag: 'crate_top',
    });
  }

  // =========================================================================
  // 5. ASPECTO MÁS DESTRUIDO: CRÁTERES, VIGAS CAÍDAS, BIDONES Y ESCOMBROS
  // =========================================================================
  const craters = [
    { x: -2.6, z: 15.8, r: 2.3 },
    { x: 3.1, z: -15.8, r: 2.5 },
    { x: -6.8, z: 3.2, r: 1.9 },
    { x: 7.4, z: -3.6, r: 2.1 },
  ];

  for (const cr of craters) {
    // Disco quemado central en la calzada
    addStaticMesh(
      group,
      new THREE.CylinderGeometry(cr.r * 0.72, cr.r * 0.84, 0.05, 14),
      matScorchCrater,
      cr.x,
      0.025,
      cr.z,
      0,
      0,
      0,
      false
    );
    // Anillo de asfalto y hormigón levantado alrededor del cráter
    for (let k = 0; k < 7; k++) {
      const ang = (k / 7) * Math.PI * 2 + cr.x * 0.4;
      const rx = cr.x + Math.cos(ang) * cr.r * 0.82;
      const rz = cr.z + Math.sin(ang) * cr.r * 0.82;
      addStaticMesh(
        group,
        new THREE.BoxGeometry(0.95, 0.24, 0.65),
        matRubbleDark,
        rx,
        0.1,
        rz,
        0.18,
        ang,
        -0.22
      );
    }
  }

  // Bidones industriales calcinados y volcados cerca de barricadas y coches
  const barrelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.92, 10);
  const barrels = [
    { x: -6.6, y: 0.46, z: 18.8, rx: 0, rz: 0 },
    { x: -6.0, y: 0.32, z: 18.2, rx: Math.PI * 0.48, rz: 0.4 },
    { x: 6.4, y: 0.46, z: -18.8, rx: 0, rz: 0 },
    { x: -2.2, y: 0.46, z: -5.4, rx: 0.08, rz: -0.05 },
    { x: 2.4, y: 0.46, z: 5.4, rx: -0.06, rz: 0.08 },
  ];
  for (const br of barrels) {
    addStaticMesh(group, barrelGeo, matRustedSteel, br.x, br.y, br.z, br.rx, 0.3, br.rz);
  }

  // Bloques de escombros de hormigón rotos y varillas dobladas en esquinas de la plaza
  const rubbleSpots = [
    { x: -16.8, z: 4.5, sx: 1.5, sy: 0.48, sz: 1.1, ry: 0.4 },
    { x: 16.8, z: -4.5, sx: 1.7, sy: 0.52, sz: 1.2, ry: -0.5 },
    { x: -9.5, z: -17.5, sx: 1.6, sy: 0.45, sz: 1.3, ry: 0.8 },
    { x: 9.5, z: 17.5, sx: 1.5, sy: 0.46, sz: 1.2, ry: -0.7 },
    { x: -1.8, z: 2.8, sx: 1.1, sy: 0.36, sz: 0.9, ry: 0.3 },
    { x: 2.1, z: -2.9, sx: 1.2, sy: 0.38, sz: 0.85, ry: -0.4 },
  ];
  for (const rb of rubbleSpots) {
    addStaticMesh(
      group,
      new THREE.BoxGeometry(rb.sx, rb.sy, rb.sz),
      matRubbleDark,
      rb.x,
      rb.sy * 0.45,
      rb.z,
      0.06,
      rb.ry,
      -0.05
    );
    // Varilla de acero torcida saliendo del bloque de escombros
    addStaticMesh(
      group,
      new THREE.CylinderGeometry(0.03, 0.03, 1.3, 6),
      matRustedSteel,
      rb.x + 0.25,
      rb.sy + 0.25,
      rb.z,
      0.55,
      rb.ry,
      0.4
    );
  }

  // Postes de luz doblados / caídos en la avenida
  addStaticMesh(group, new THREE.CylinderGeometry(0.09, 0.11, 4.8, 8), matRustedSteel, -8.8, 1.35, -14.2, 0.92, 0.2, 0.35);
  addStaticMesh(group, new THREE.CylinderGeometry(0.09, 0.11, 4.8, 8), matRustedSteel, 8.8, 1.35, 14.2, -0.88, -0.25, -0.3);

  return { walkableSurfaces, elevatedColliders };
}
