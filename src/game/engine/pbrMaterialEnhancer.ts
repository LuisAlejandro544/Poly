/**
 * Mejora procedural de materiales PBR, UVs proyectadas y variación cromática en tiempo de carga.
 *
 * Lógica y propósito:
 * - Genera UVs triplanares (Box Projection) una sola vez al cargar.
 * - Fabrica texturas procedurales en sRGB (hormigón, asfalto, chapa, acero cepillado,
 *   polímero punteado, camuflaje táctico militar aliado/hostil y tejido cordura/kevlar).
 * - Aplica pieles reales de soldado táctico en tercera persona y acabados PBR para todas las armas
 *   (AK-47, MP40, AWM .338, Glock 18 y futuras armas cargadas desde Lua).
 */

import * as THREE from 'three';
import type { WeaponId } from '../../lua/luaRuntime';

interface SharedTextures {
  concrete: THREE.CanvasTexture;
  asphalt: THREE.CanvasTexture;
  carPaint: THREE.CanvasTexture;
  corrugated: THREE.CanvasTexture;
  sandbag: THREE.CanvasTexture;
  polymerStipple: THREE.CanvasTexture;
  brushedSteel: THREE.CanvasTexture;
  camoAlly: THREE.CanvasTexture;
  camoHostile: THREE.CanvasTexture;
  kevlarCordura: THREE.CanvasTexture;
}

let cachedTextures: SharedTextures | null = null;
const sharedSoldierTeamMats = new Map<string, THREE.MeshStandardMaterial>();

function makeDeterministicRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function buildCanvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  repeat = 1,
  anisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function buildCamoTexture(
  seed: number,
  palette: [string, string, string, string],
  anisotropy: number
): THREE.CanvasTexture {
  return buildCanvasTexture(
    256,
    (ctx, s) => {
      const rand = makeDeterministicRng(seed);
      ctx.fillStyle = palette[0];
      ctx.fillRect(0, 0, s, s);

      // Manchas tácticas tipo woodland/multicam digital
      for (let i = 0; i < 160; i++) {
        ctx.fillStyle = palette[1 + Math.floor(rand() * 3)];
        const x = rand() * s;
        const y = rand() * s;
        const w = 10 + rand() * 34;
        const h = 8 + rand() * 24;
        ctx.fillRect(x, y, w, h);
      }

      // Micro-pixeles digitales y trama ripstop
      for (let i = 0; i < 550; i++) {
        ctx.fillStyle = palette[Math.floor(rand() * 4)];
        ctx.fillRect(Math.floor(rand() * 64) * 4, Math.floor(rand() * 64) * 4, 4, 4);
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.09)';
      ctx.lineWidth = 1;
      for (let g = 0; g < s; g += 8) {
        ctx.beginPath();
        ctx.moveTo(0, g);
        ctx.lineTo(s, g);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(g, 0);
        ctx.lineTo(g, s);
        ctx.stroke();
      }
    },
    1,
    anisotropy
  );
}

export function getSharedPbrTextures(maxAnisotropy: number): SharedTextures {
  return getSharedTextures(maxAnisotropy);
}

function getSharedTextures(maxAnisotropy: number): SharedTextures {
  if (cachedTextures) return cachedTextures;
  const aniso = Math.max(1, Math.min(4, maxAnisotropy));

  const concrete = buildCanvasTexture(
    256,
    (ctx, s) => {
      const rand = makeDeterministicRng(101);
      ctx.fillStyle = '#e6e4df';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 2600; i++) {
        const x = rand() * s;
        const y = rand() * s;
        const r = 1 + rand() * 1.4;
        const lum = Math.floor(214 + (rand() - 0.5) * 34);
        ctx.fillStyle = `rgb(${lum},${lum - 2},${lum - 5})`;
        ctx.fillRect(x, y, r, r);
      }
      ctx.strokeStyle = 'rgba(80,76,70,0.13)';
      ctx.lineWidth = 1.5;
      for (let g = 64; g < s; g += 64) {
        ctx.beginPath();
        ctx.moveTo(0, g);
        ctx.lineTo(s, g);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(g, 0);
        ctx.lineTo(g, s);
        ctx.stroke();
      }
    },
    1,
    aniso
  );

  const asphalt = buildCanvasTexture(
    256,
    (ctx, s) => {
      const rand = makeDeterministicRng(202);
      ctx.fillStyle = '#31353c';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 2400; i++) {
        const x = rand() * s;
        const y = rand() * s;
        const v = Math.floor(42 + rand() * 28);
        ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
        ctx.fillRect(x, y, 1.5, 1.5);
      }
      ctx.strokeStyle = 'rgba(18,20,24,0.32)';
      ctx.lineWidth = 1.2;
      for (let c = 0; c < 6; c++) {
        ctx.beginPath();
        let cx = rand() * s;
        let cy = rand() * s;
        ctx.moveTo(cx, cy);
        for (let step = 0; step < 5; step++) {
          cx += (rand() - 0.5) * 44;
          cy += (rand() - 0.5) * 44;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
    },
    1,
    aniso
  );

  const carPaint = buildCanvasTexture(
    128,
    (ctx, s) => {
      const rand = makeDeterministicRng(303);
      ctx.fillStyle = '#efefef';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 900; i++) {
        const x = rand() * s;
        const y = rand() * s;
        const isWarmWear = rand() > 0.85;
        ctx.fillStyle = isWarmWear ? 'rgba(135,78,45,0.12)' : 'rgba(120,124,132,0.08)';
        ctx.fillRect(x, y, 1 + rand() * 1.5, 1 + rand() * 1.5);
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 0.8;
      for (let i = 0; i < 12; i++) {
        const x = rand() * s;
        const y = rand() * s;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rand() - 0.5) * 18, y + (rand() - 0.5) * 6);
        ctx.stroke();
      }
    },
    1,
    aniso
  );

  const corrugated = buildCanvasTexture(
    128,
    (ctx, s) => {
      ctx.fillStyle = '#e4e4e4';
      ctx.fillRect(0, 0, s, s);
      for (let x = 0; x < s; x += 16) {
        const grad = ctx.createLinearGradient(x, 0, x + 16, 0);
        grad.addColorStop(0, '#a6a6a6');
        grad.addColorStop(0.5, '#f2f2f2');
        grad.addColorStop(1, '#9a9a9a');
        ctx.fillStyle = grad;
        ctx.fillRect(x, 0, 16, s);
      }
    },
    1,
    aniso
  );

  const sandbag = buildCanvasTexture(
    128,
    (ctx, s) => {
      const rand = makeDeterministicRng(404);
      ctx.fillStyle = '#d4c3a1';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = 'rgba(95,78,50,0.28)';
      ctx.lineWidth = 1;
      for (let i = 0; i < s; i += 6) {
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(s, i);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, s);
        ctx.stroke();
      }
      for (let i = 0; i < 300; i++) {
        ctx.fillStyle = `rgba(90,72,44,${0.08 + rand() * 0.14})`;
        ctx.fillRect(rand() * s, rand() * s, 3, 2);
      }
    },
    1,
    aniso
  );

  const polymerStipple = buildCanvasTexture(
    128,
    (ctx, s) => {
      const rand = makeDeterministicRng(505);
      ctx.fillStyle = '#e8e6e2';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 2) {
        for (let x = 0; x < s; x += 2) {
          const lum = Math.floor(224 + (rand() - 0.5) * 28);
          ctx.fillStyle = `rgb(${lum},${lum},${lum})`;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    },
    1,
    aniso
  );

  const brushedSteel = buildCanvasTexture(
    128,
    (ctx, s) => {
      const rand = makeDeterministicRng(606);
      ctx.fillStyle = '#e6e8ec';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 2) {
        const lum = Math.floor(215 + (rand() - 0.5) * 38);
        ctx.fillStyle = `rgb(${lum},${lum},${lum + 4})`;
        ctx.fillRect(0, y, s, 1);
      }
    },
    1,
    aniso
  );

  // Uniforme camuflado urbano/bosque para escuadrón aliado
  const camoAlly = buildCamoTexture(707, ['#3a493c', '#293530', '#4f614d', '#647364'], aniso);
  // Uniforme camuflado árido/táctico oscuro para fuerza hostil
  const camoHostile = buildCamoTexture(808, ['#574636', '#352c24', '#725c46', '#28231f'], aniso);

  // Tejido balístico Cordura / cintas MOLLE para chalecos y cascos
  const kevlarCordura = buildCanvasTexture(
    128,
    (ctx, s) => {
      const rand = makeDeterministicRng(909);
      ctx.fillStyle = '#d6d9dc';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 4) {
        for (let x = 0; x < s; x += 4) {
          const v = Math.floor(204 + (rand() - 0.5) * 30);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(x, y, 3, 3);
        }
      }
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      for (let y = 12; y < s; y += 24) {
        ctx.fillRect(0, y, s, 5);
      }
    },
    1,
    aniso
  );

  cachedTextures = {
    concrete,
    asphalt,
    carPaint,
    corrugated,
    sandbag,
    polymerStipple,
    brushedSteel,
    camoAlly,
    camoHostile,
    kevlarCordura,
  };
  return cachedTextures;
}

function ensureBoxProjectedUvs(geometry: THREE.BufferGeometry, uvScale: number): void {
  if (geometry.getAttribute('uv')) return;
  const pos = geometry.getAttribute('position');
  if (!pos) return;
  if (!geometry.getAttribute('normal')) {
    geometry.computeVertexNormals();
  }
  const norm = geometry.getAttribute('normal');
  const uvs = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));

    let u = 0;
    let v = 0;
    if (ny >= nx && ny >= nz) {
      u = x * uvScale;
      v = z * uvScale;
    } else if (nx >= nz) {
      u = z * uvScale;
      v = y * uvScale;
    } else {
      u = x * uvScale;
      v = y * uvScale;
    }
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }

  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

function applyCarVertexColors(geometry: THREE.BufferGeometry): void {
  const pos = geometry.getAttribute('position');
  if (!pos) return;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);

    if (vx < 0 && vz > 4) {
      c.setHex(0xb23a2c);
    } else if (vx > 0 && vz < -4) {
      c.setHex(0xd4962a);
    } else if (vx < -15) {
      c.setHex(0x3a648a);
    } else {
      c.setHex(0x3d7359);
    }

    const heightFactor = vy < 0.48 ? 0.58 : vy > 1.05 ? 1.06 : 0.92;
    c.multiplyScalar(heightFactor);

    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function applyConcreteStructureVertexColors(geometry: THREE.BufferGeometry): void {
  const pos = geometry.getAttribute('position');
  if (!pos) return;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);

    const isSkyline = Math.abs(vx) > 40 || Math.abs(vz) > 44;
    const isPerimeter = !isSkyline && (Math.abs(vx) > 35.5 || Math.abs(vz) > 35.5);
    const isBarrier = Math.abs(vx) < 12 && Math.abs(vz) > 8 && Math.abs(vz) < 23 && vy < 1.3;
    const isMetroCenter = Math.abs(vx) < 7.5 && Math.abs(vz) < 6.5 && vy < 6.0;

    if (isSkyline) {
      if (vx < 0 && vz < 0) c.setHex(0x4b5c6e);
      else if (vx >= 0 && vz < 0) c.setHex(0x5b5568);
      else if (vx < 0 && vz >= 0) c.setHex(0x53665e);
      else c.setHex(0x475563);
    } else if (isPerimeter) {
      c.setHex(vy > 2.75 ? 0x8f6e44 : 0x626a75);
    } else if (isBarrier) {
      c.setHex(vy > 0.88 ? 0xd99b26 : 0x9fa5ad);
    } else if (isMetroCenter) {
      c.setHex(vy > 3.9 ? 0x5c6978 : 0xaab0b8);
    } else if (vx < -14 && vz > 6) {
      c.setHex(0xab6c52);
    } else if (vx > 14 && vz > 6) {
      c.setHex(0xb89c6a);
    } else if (vx < -14 && vz < -6) {
      c.setHex(0x637d96);
    } else if (vx > 14 && vz < -6) {
      c.setHex(0x708568);
    } else {
      c.setHex(0x948e84);
    }

    const groundGrime = vy < 0.75 ? 0.78 + (Math.max(0, vy) / 0.75) * 0.22 : 1.0;
    c.multiplyScalar(groundGrime);

    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

export function enhanceMapPbrVisuals(mapRoot: THREE.Object3D, maxAnisotropy: number): void {
  const tex = getSharedTextures(maxAnisotropy);

  mapRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (!mat) return;

    switch (mesh.name) {
      case 'AbandonedVehicles': {
        ensureBoxProjectedUvs(mesh.geometry, 0.55);
        applyCarVertexColors(mesh.geometry);
        mat.dispose();
        mesh.material = new THREE.MeshStandardMaterial({
          map: tex.carPaint,
          vertexColors: true,
          metalness: 0.62,
          roughness: 0.34,
          envMapIntensity: 1.38,
        });
        break;
      }
      case 'VehicleWheels': {
        mat.color.setHex(0x1b1e24);
        mat.roughness = 0.88;
        mat.metalness = 0.08;
        mat.envMapIntensity = 0.65;
        break;
      }
      case 'MetroConcreteStructures': {
        ensureBoxProjectedUvs(mesh.geometry, 0.24);
        applyConcreteStructureVertexColors(mesh.geometry);
        mat.dispose();
        mesh.material = new THREE.MeshStandardMaterial({
          map: tex.concrete,
          vertexColors: true,
          metalness: 0.04,
          roughness: 0.86,
          envMapIntensity: 0.78,
        });
        break;
      }
      case 'UrbanGround': {
        ensureBoxProjectedUvs(mesh.geometry, 0.14);
        mat.dispose();
        mesh.material = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: tex.asphalt,
          metalness: 0.06,
          roughness: 0.86,
          envMapIntensity: 0.72,
        });
        break;
      }
      case 'SidewalksAndPlaza': {
        ensureBoxProjectedUvs(mesh.geometry, 0.32);
        mat.dispose();
        mesh.material = new THREE.MeshStandardMaterial({
          color: 0x9b958b,
          map: tex.concrete,
          metalness: 0.02,
          roughness: 0.88,
          envMapIntensity: 0.7,
        });
        break;
      }
      case 'OliveContainers': {
        ensureBoxProjectedUvs(mesh.geometry, 0.45);
        mat.color.setHex(0x4b6e3f);
        mat.map = tex.corrugated;
        mat.metalness = 0.52;
        mat.roughness = 0.48;
        mat.envMapIntensity = 1.2;
        mat.needsUpdate = true;
        break;
      }
      case 'RustContainers': {
        ensureBoxProjectedUvs(mesh.geometry, 0.45);
        mat.color.setHex(0xa83b28);
        mat.map = tex.corrugated;
        mat.metalness = 0.52;
        mat.roughness = 0.5;
        mat.envMapIntensity = 1.2;
        mat.needsUpdate = true;
        break;
      }
      case 'SandbagBunkers': {
        ensureBoxProjectedUvs(mesh.geometry, 1.4);
        mat.color.setHex(0xc4ab7d);
        mat.map = tex.sandbag;
        mat.metalness = 0.0;
        mat.roughness = 0.92;
        mat.envMapIntensity = 0.65;
        mat.needsUpdate = true;
        break;
      }
      case 'MetroSteelRebar': {
        mat.color.setHex(0x7c432b);
        mat.metalness = 0.75;
        mat.roughness = 0.44;
        mat.envMapIntensity = 1.25;
        break;
      }
      case 'RoadMarkings': {
        mat.color.setHex(0xdcb448);
        mat.roughness = 0.76;
        break;
      }
      default:
        break;
    }
  });
}

/**
 * Mejora PBR para el campo de batalla de Trincheras (mar, arena de desembarco, barro,
 * hierba, pasarelas de madera, búnkeres de hormigón, lanchas Higgins y casas de piedra).
 */
export function enhanceTrincherasPbrVisuals(mapRoot: THREE.Object3D, maxAnisotropy: number): void {
  const tex = getSharedTextures(maxAnisotropy);

  mapRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (!mat) return;

    if (mesh.name === 'OceanWater') {
      mat.color.setHex(0x164966);
      mat.metalness = 0.24;
      mat.roughness = 0.16;
      mat.envMapIntensity = 1.65;
    } else if (mesh.name === 'BeachSand') {
      ensureBoxProjectedUvs(mesh.geometry, 0.22);
      mat.map = tex.sandbag;
      mat.color.setHex(0xc7ad7c);
      mat.roughness = 0.9;
      mat.metalness = 0.0;
      mat.envMapIntensity = 0.65;
      mat.needsUpdate = true;
    } else if (mesh.name === 'BattlefieldMud' || mesh.name === 'BattlefieldGrass') {
      ensureBoxProjectedUvs(mesh.geometry, 0.16);
      mat.map = tex.concrete;
      mat.color.setHex(mesh.name === 'BattlefieldGrass' ? 0x4b5b39 : 0x524436);
      mat.roughness = 0.92;
      mat.metalness = 0.0;
      mat.envMapIntensity = 0.58;
      mat.needsUpdate = true;
    } else if (mesh.name === 'TrenchDuckboards' || mesh.name === 'TrenchTimberWalls') {
      ensureBoxProjectedUvs(mesh.geometry, 0.45);
      mat.map = tex.sandbag;
      mat.color.setHex(mesh.name === 'TrenchDuckboards' ? 0x6b4c30 : 0x4b331f);
      mat.roughness = 0.85;
      mat.envMapIntensity = 0.72;
      mat.needsUpdate = true;
    } else if (mesh.name === 'ConcreteBunkers' || mesh.name === 'VillageHousesWalls') {
      ensureBoxProjectedUvs(mesh.geometry, 0.26);
      mat.map = tex.concrete;
      mat.color.setHex(mesh.name === 'ConcreteBunkers' ? 0x807e78 : 0xb2a38d);
      mat.roughness = 0.86;
      mat.envMapIntensity = 0.78;
      mat.needsUpdate = true;
    } else if (mesh.name === 'SandbagWalls') {
      ensureBoxProjectedUvs(mesh.geometry, 1.3);
      mat.map = tex.sandbag;
      mat.color.setHex(0xc4aa7a);
      mat.roughness = 0.92;
      mat.needsUpdate = true;
    } else if (mesh.name.startsWith('Higgins')) {
      ensureBoxProjectedUvs(mesh.geometry, 0.35);
      mat.map = tex.brushedSteel;
      mat.color.setHex(0x465159);
      mat.metalness = 0.76;
      mat.roughness = 0.42;
      mat.envMapIntensity = 1.3;
      mat.needsUpdate = true;
    } else if (mesh.name === 'VillageHousesRoofs') {
      ensureBoxProjectedUvs(mesh.geometry, 0.4);
      mat.map = tex.corrugated;
      mat.color.setHex(0x7c3b29);
      mat.roughness = 0.72;
      mat.envMapIntensity = 0.85;
      mat.needsUpdate = true;
    }
  });
}

/**
 * Aplica pieles tácticas reales (uniforme camuflado, chaleco Cordura/MOLLE, casco,
 * rostro con pasamontañas y equipo militar) al modelo articulado del soldado.
 */
export function enhanceSoldierBotVisuals(
  botRoot: THREE.Object3D,
  team: 0 | 1,
  shadowsEnabled: boolean,
  maxAnisotropy = 4
): void {
  const tex = getSharedTextures(maxAnisotropy);

  botRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    mesh.castShadow = shadowsEnabled;
    mesh.receiveShadow = true;

    const orig = mesh.material as THREE.MeshStandardMaterial;
    if (!orig) return;

    ensureBoxProjectedUvs(mesh.geometry, 2.2);
    const matName = orig.name || mesh.name;
    const key = `${team}:${matName}`;
    let mat = sharedSoldierTeamMats.get(key);

    if (!mat) {
      if (matName.includes('UniformMat')) {
        mat = new THREE.MeshStandardMaterial({
          name: `${matName}_TacticalCamo`,
          color: 0xffffff,
          map: team === 0 ? tex.camoAlly : tex.camoHostile,
          metalness: 0.02,
          roughness: 0.86,
          envMapIntensity: 0.68,
        });
      } else if (matName.includes('ArmorMat')) {
        mat = new THREE.MeshStandardMaterial({
          name: `${matName}_PlateCarrier`,
          color: team === 0 ? 0x3b4d44 : 0x4b3a30,
          map: tex.kevlarCordura,
          metalness: 0.08,
          roughness: 0.72,
          envMapIntensity: 0.78,
        });
      } else if (matName.includes('GearMat')) {
        mat = new THREE.MeshStandardMaterial({
          name: `${matName}_Gear`,
          color: 0x1e2226,
          map: tex.polymerStipple,
          metalness: 0.14,
          roughness: 0.78,
          envMapIntensity: 0.7,
        });
      } else if (matName.includes('SkinMat')) {
        mat = new THREE.MeshStandardMaterial({
          name: 'SkinMat_Tactical',
          color: 0xc28e70,
          metalness: 0.0,
          roughness: 0.68,
          envMapIntensity: 0.48,
        });
      } else if (matName.includes('VisorMat')) {
        const visorTint = team === 0 ? 0x38bdf8 : 0xef4444;
        mat = new THREE.MeshStandardMaterial({
          name: `${matName}_Visor`,
          color: visorTint,
          emissive: visorTint,
          emissiveIntensity: 0.45,
          metalness: 0.85,
          roughness: 0.16,
          envMapIntensity: 1.4,
        });
      } else if (matName.includes('BotGunMat')) {
        mat = new THREE.MeshStandardMaterial({
          name: `${matName}_Steel`,
          color: 0x24282e,
          map: tex.brushedSteel,
          metalness: 0.86,
          roughness: 0.32,
          envMapIntensity: 1.25,
        });
      } else {
        mat = orig.clone();
        mat.envMapIntensity = 0.82;
      }
      sharedSoldierTeamMats.set(key, mat);
    }

    mesh.material = mat;
  });
}

/**
 * Mejora los materiales PBR y el contraste cromático de cualquier arma
 * (Glock 18, AK-47, MP40, AWM .338 o futuras armas agregadas en Lua).
 */
export function enhanceWeaponPbrVisuals(
  weaponGroup: THREE.Object3D,
  weaponId: WeaponId,
  maxAnisotropy: number
): void {
  const tex = getSharedTextures(maxAnisotropy);

  weaponGroup.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const existing = mesh.material as THREE.MeshStandardMaterial;
    if (!existing) return;

    if (weaponId === 'glock18') {
      switch (mesh.name) {
        case 'Frame': {
          ensureBoxProjectedUvs(mesh.geometry, 12.0);
          mesh.material = new THREE.MeshStandardMaterial({
            color: 0xa68352,
            map: tex.polymerStipple,
            metalness: 0.06,
            roughness: 0.66,
            envMapIntensity: 0.88,
          });
          break;
        }
        case 'Slide': {
          ensureBoxProjectedUvs(mesh.geometry, 8.0);
          mesh.material = new THREE.MeshStandardMaterial({
            color: 0x222b38,
            map: tex.brushedSteel,
            metalness: 0.86,
            roughness: 0.22,
            envMapIntensity: 1.48,
          });
          break;
        }
        case 'Barrel': {
          ensureBoxProjectedUvs(mesh.geometry, 10.0);
          mesh.material = new THREE.MeshStandardMaterial({
            color: 0xd19c42,
            map: tex.brushedSteel,
            metalness: 0.92,
            roughness: 0.18,
            envMapIntensity: 1.55,
          });
          break;
        }
        case 'Trigger': {
          mesh.material = new THREE.MeshStandardMaterial({
            color: 0xd14424,
            metalness: 0.36,
            roughness: 0.36,
            envMapIntensity: 1.1,
          });
          break;
        }
        case 'Magazine': {
          mesh.material = new THREE.MeshStandardMaterial({
            color: 0x1d2128,
            metalness: 0.12,
            roughness: 0.62,
            envMapIntensity: 0.85,
          });
          break;
        }
        case 'FrontSightDot': {
          mesh.material = new THREE.MeshStandardMaterial({
            color: 0x34d399,
            emissive: 0x22c55e,
            emissiveIntensity: 1.35,
            roughness: 0.25,
          });
          break;
        }
        default: {
          existing.envMapIntensity = 1.05;
          break;
        }
      }
      return;
    }

    if (weaponId === 'ak47') {
      if (mesh.name === 'Receiver' || mesh.name === 'BarrelAssembly' || mesh.name === 'Magazine') {
        ensureBoxProjectedUvs(mesh.geometry, 7.0);
        existing.map = tex.brushedSteel;
        existing.envMapIntensity = 1.38;
        existing.roughness = Math.max(0.24, existing.roughness * 0.85);
        existing.needsUpdate = true;
      } else if (mesh.name === 'BoltCarrier') {
        existing.envMapIntensity = 1.6;
      } else {
        existing.envMapIntensity = 0.9;
      }
      return;
    }

    if (weaponId === 'awm') {
      if (mesh.name === 'Chassis') {
        ensureBoxProjectedUvs(mesh.geometry, 8.0);
        existing.color.setHex(0x4b5c34);
        existing.map = tex.polymerStipple;
        existing.roughness = 0.62;
        existing.metalness = 0.08;
        existing.envMapIntensity = 0.92;
        existing.needsUpdate = true;
      } else if (mesh.name === 'ScopeLens') {
        existing.metalness = 0.94;
        existing.roughness = 0.06;
        existing.envMapIntensity = 1.8;
      } else if (mesh.name === 'Receiver' || mesh.name === 'BarrelAssembly' || mesh.name === 'BoltCarrier' || mesh.name === 'Magazine' || mesh.name === 'Scope') {
        ensureBoxProjectedUvs(mesh.geometry, 7.5);
        existing.map = tex.brushedSteel;
        existing.envMapIntensity = mesh.name === 'BoltCarrier' ? 1.65 : 1.32;
        existing.needsUpdate = true;
      } else {
        existing.envMapIntensity = 0.9;
      }
      return;
    }

    if (weaponId === 'mp40') {
      if (mesh.name === 'BakeliteFrame') {
        ensureBoxProjectedUvs(mesh.geometry, 9.0);
        existing.color.setHex(0x692f1b);
        existing.map = tex.polymerStipple;
        existing.roughness = 0.44;
        existing.envMapIntensity = 0.95;
        existing.needsUpdate = true;
      } else if (mesh.name === 'Receiver' || mesh.name === 'BarrelAssembly' || mesh.name === 'BoltCarrier' || mesh.name === 'Magazine') {
        ensureBoxProjectedUvs(mesh.geometry, 7.5);
        existing.map = tex.brushedSteel;
        existing.envMapIntensity = 1.38;
        existing.needsUpdate = true;
      } else {
        existing.envMapIntensity = 0.9;
      }
      return;
    }

    if (weaponId === 'mg42') {
      if (mesh.name === 'AmmoBelt') {
        existing.color.setHex(0xd4a438);
        existing.metalness = 0.94;
        existing.roughness = 0.2;
        existing.envMapIntensity = 1.65;
      } else if (mesh.name === 'Receiver' || mesh.name === 'BarrelAssembly' || mesh.name === 'BoltCarrier' || mesh.name === 'Magazine') {
        ensureBoxProjectedUvs(mesh.geometry, 7.5);
        existing.map = tex.brushedSteel;
        existing.envMapIntensity = 1.45;
        existing.needsUpdate = true;
      } else {
        existing.envMapIntensity = 0.92;
      }
      return;
    }

    // Mejora genérica automática para futuras armas definidas desde Lua
    ensureBoxProjectedUvs(mesh.geometry, 7.0);
    if (existing.metalness > 0.45) {
      existing.map = existing.map ?? tex.brushedSteel;
      existing.envMapIntensity = 1.35;
    } else {
      existing.map = existing.map ?? tex.polymerStipple;
      existing.envMapIntensity = 0.92;
    }
    existing.needsUpdate = true;
  });
}
