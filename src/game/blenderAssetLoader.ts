/**
 * Cargador asíncrono de modelos .glb exportados desde Blender 4.2.
 * Utiliza THREE.GLTFLoader y reporta progreso real de descarga para la pantalla de carga.
 * Habilita sombras PBR y conserva clips de animación NLA (Idle, Fire, Reload, Draw, Run, Shoot, Death).
 */

import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export interface BlenderAssetBundle {
  metropolitano: GLTF;
  ak47: GLTF;
  glock18: GLTF;
  shellCasing: GLTF;
  soldierBot: GLTF;
}

function loadGltfWithProgress(
  loader: GLTFLoader,
  url: string,
  onStepProgress: (ratio: number) => void
): Promise<GLTF> {
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        gltf.scene.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
          }
        });
        onStepProgress(1);
        resolve(gltf);
      },
      (evt) => {
        if (evt.total > 0) {
          onStepProgress(Math.min(0.95, evt.loaded / evt.total));
        }
      },
      (err) => {
        reject(new Error(`Error cargando modelo Blender ${url}: ${String(err)}`));
      }
    );
  });
}

export async function loadAllBlenderAssets(
  onProgress: (fraction: number, currentAssetLabel: string) => void
): Promise<BlenderAssetBundle> {
  const loader = new GLTFLoader();
  const entries: Array<{ key: keyof BlenderAssetBundle; url: string; label: string }> = [
    { key: 'metropolitano', url: '/models/metropolitano.glb', label: 'Mapa 3D Metropolitano (Blender)' },
    { key: 'ak47', url: '/models/rifle_762.glb', label: 'Modelo AK-47 y animaciones' },
    { key: 'glock18', url: '/models/pistol_9mm.glb', label: 'Modelo Glock 18 y animaciones' },
    { key: 'shellCasing', url: '/models/shell_casing.glb', label: 'Casquillo balístico 3D' },
    { key: 'soldierBot', url: '/models/soldier_bot.glb', label: 'Personaje táctico y animaciones' },
  ];

  const weights = new Array(entries.length).fill(0);
  const emitProgress = (label: string) => {
    const sum = weights.reduce((a, b) => a + b, 0);
    onProgress(sum / entries.length, label);
  };

  const results = await Promise.all(
    entries.map((entry, idx) =>
      loadGltfWithProgress(loader, entry.url, (ratio) => {
        weights[idx] = ratio;
        emitProgress(entry.label);
      })
    )
  );

  return {
    metropolitano: results[0],
    ak47: results[1],
    glock18: results[2],
    shellCasing: results[3],
    soldierBot: results[4],
  };
}

export function cloneBlenderObject(root: THREE.Object3D): THREE.Object3D {
  return SkeletonUtils.clone(root);
}
