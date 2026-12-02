/**
 * Cargador asíncrono y extensible de modelos .glb exportados desde Blender/Three.
 * Utiliza THREE.GLTFLoader y reporta progreso real de descarga para la pantalla de carga.
 * Carga dinámicamente todos los modelos definidos en `WEAPONS` (weapons.lua) y el entorno.
 */

import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { loadActiveAlphaReleaseBinary } from './alphaReleaseUpdater';
import type { WeaponId, WeaponSpec } from '../lua/luaRuntime';

export interface BlenderAssetBundle {
  metropolitano: GLTF;
  trincheras?: GLTF | null;
  weaponsByUrl: Record<string, GLTF>;
  shellCasing: GLTF;
  soldierBot: GLTF;
}

function finalizeLoadedGltf(gltf: GLTF): GLTF {
  gltf.scene.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
  return gltf;
}

function toAlphaModelLogicalPath(url: string): string {
  const clean = url.split('?')[0];
  const fileName = clean.split('/').pop() || 'model.glb';
  return `models/${fileName}`;
}

function loadGltfWithProgress(
  loader: GLTFLoader,
  url: string,
  logicalPath: string,
  onStepProgress: (ratio: number) => void
): Promise<GLTF> {
  return new Promise((resolve, reject) => {
    const loadFromBundled = () => {
      loader.load(
        url,
        (gltf) => {
          onStepProgress(1);
          resolve(finalizeLoadedGltf(gltf));
        },
        (evt) => {
          if (evt.total > 0) {
            onStepProgress(Math.min(0.95, evt.loaded / evt.total));
          }
        },
        (err) => {
          reject(new Error(`Error cargando modelo ${url}: ${String(err)}`));
        }
      );
    };

    void loadActiveAlphaReleaseBinary(logicalPath)
      .then((overrideBytes) => {
        if (!overrideBytes) {
          loadFromBundled();
          return;
        }
        loader.parse(
          overrideBytes.slice().buffer,
          '',
          (gltf) => {
            onStepProgress(1);
            resolve(finalizeLoadedGltf(gltf));
          },
          () => {
            loadFromBundled();
          }
        );
      })
      .catch(() => {
        loadFromBundled();
      });
  });
}

export async function loadAllBlenderAssets(
  weapons: Record<WeaponId, WeaponSpec>,
  onProgress: (fraction: number, currentAssetLabel: string) => void
): Promise<BlenderAssetBundle> {
  const loader = new GLTFLoader();

  const uniqueWeaponUrls = new Map<string, string>();
  for (const spec of Object.values(weapons)) {
    if (!uniqueWeaponUrls.has(spec.modelUrl)) {
      uniqueWeaponUrls.set(spec.modelUrl, spec.name);
    }
  }

  const entries: Array<{
    kind: 'map' | 'casing' | 'bot' | 'weapon';
    url: string;
    logicalPath: string;
    label: string;
  }> = [
    {
      kind: 'map',
      url: '/models/metropolitano.glb',
      logicalPath: 'models/metropolitano.glb',
      label: 'Mapa 3D Metropolitano (Blender)',
    },
    ...Array.from(uniqueWeaponUrls.entries()).map(([url, name]) => ({
      kind: 'weapon' as const,
      url,
      logicalPath: toAlphaModelLogicalPath(url),
      label: `Modelo ${name} y animaciones`,
    })),
    {
      kind: 'casing',
      url: '/models/shell_casing.glb',
      logicalPath: 'models/shell_casing.glb',
      label: 'Casquillo balístico 3D',
    },
    {
      kind: 'bot',
      url: '/models/soldier_bot.glb',
      logicalPath: 'models/soldier_bot.glb',
      label: 'Soldados tácticos y animaciones',
    },
  ];

  const weights = new Array(entries.length).fill(0);
  const emitProgress = (label: string) => {
    const sum = weights.reduce((a, b) => a + b, 0);
    onProgress(sum / entries.length, label);
  };

  const results = await Promise.all(
    entries.map((entry, idx) =>
      loadGltfWithProgress(loader, entry.url, entry.logicalPath, (ratio) => {
        weights[idx] = ratio;
        emitProgress(entry.label);
      })
    )
  );

  let metropolitano!: GLTF;
  let shellCasing!: GLTF;
  let soldierBot!: GLTF;
  const weaponsByUrl: Record<string, GLTF> = {};

  entries.forEach((entry, idx) => {
    const gltf = results[idx];
    if (entry.kind === 'map') metropolitano = gltf;
    else if (entry.kind === 'casing') shellCasing = gltf;
    else if (entry.kind === 'bot') soldierBot = gltf;
    else weaponsByUrl[entry.url] = gltf;
  });

  return {
    metropolitano,
    weaponsByUrl,
    shellCasing,
    soldierBot,
  };
}

export async function loadTrincherasMapAsset(
  mapUrl: string,
  onProgress: (ratio: number, label: string) => void
): Promise<GLTF> {
  const loader = new GLTFLoader();
  const logicalPath = toAlphaModelLogicalPath(mapUrl);
  onProgress(0.05, 'Descargando mapa de Trincheras (.glb) y lanchas Higgins...');
  const gltf = await loadGltfWithProgress(loader, mapUrl, logicalPath, (ratio) => {
    onProgress(0.05 + ratio * 0.9, 'Cargando terreno de trincheras, casas y lanchas...');
  });
  onProgress(1, 'Campo de batalla de Trincheras listo');
  return gltf;
}

export function cloneBlenderObject(root: THREE.Object3D): THREE.Object3D {
  return SkeletonUtils.clone(root);
}
