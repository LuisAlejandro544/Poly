/**
 * Gestor de modelos 3D de armas en primera persona y vitrina de Armería.
 * Construye los rigs desde los .glb de Blender con AnimationMixer, clips NLA
 * (Idle, Fire, Reload, Draw), puntos de boca/expulsión y fogonazos.
 */

import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { cloneBlenderObject, type BlenderAssetBundle } from '../blenderAssetLoader';
import type { WeaponId } from '../../lua/luaRuntime';
import type { WeaponInstanceRig } from './types';
import type { VfxPoolManager } from './vfxPool';
import { enhanceWeaponPbrVisuals } from './pbrMaterialEnhancer';

export function createWeaponRigFromGltf(
  gltf: GLTF,
  vfx: VfxPoolManager,
  weaponId: WeaponId,
  maxAnisotropy: number,
  castShadow = false
): WeaponInstanceRig {
  const cloned = cloneBlenderObject(gltf.scene);
  enhanceWeaponPbrVisuals(cloned, weaponId, maxAnisotropy);
  const group = new THREE.Group();
  group.add(cloned);

  cloned.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      (obj as THREE.Mesh).castShadow = castShadow;
      (obj as THREE.Mesh).receiveShadow = true;
    }
  });

  const muzzlePoint = cloned.getObjectByName('MuzzlePoint') ?? cloned;
  const ejectionPort = cloned.getObjectByName('EjectionPort') ?? cloned;

  const muzzleFlashGroup = vfx.createMuzzleFlashGroup(0.24);
  muzzleFlashGroup.visible = false;
  muzzlePoint.add(muzzleFlashGroup);

  const mixer = new THREE.AnimationMixer(cloned);
  const clips: Record<string, THREE.AnimationAction> = {};
  for (const clip of gltf.animations) {
    const action = mixer.clipAction(clip);
    if (clip.name === 'Idle') {
      action.loop = THREE.LoopRepeat;
    } else {
      action.loop = THREE.LoopOnce;
      action.clampWhenFinished = false;
    }
    clips[clip.name] = action;
  }
  clips['Idle']?.play();

  return {
    group,
    mixer,
    clips,
    muzzlePoint,
    ejectionPort,
    muzzleFlashGroup,
  };
}

export function buildFirstPersonWeaponRigs(
  assets: BlenderAssetBundle,
  weaponAnchor: THREE.Group,
  vfx: VfxPoolManager,
  maxAnisotropy = 4
): Partial<Record<WeaponId, WeaponInstanceRig>> {
  const akRig = createWeaponRigFromGltf(assets.ak47, vfx, 'ak47', maxAnisotropy, false);
  const g18Rig = createWeaponRigFromGltf(assets.glock18, vfx, 'glock18', maxAnisotropy, false);

  weaponAnchor.add(akRig.group, g18Rig.group);
  akRig.group.visible = true;
  g18Rig.group.visible = false;

  return {
    ak47: akRig,
    glock18: g18Rig,
  };
}

export function buildArmoryShowcaseRigs(
  assets: BlenderAssetBundle,
  armoryRig: THREE.Group,
  vfx: VfxPoolManager,
  maxAnisotropy = 4
): Partial<Record<WeaponId, WeaponInstanceRig>> {
  const ak = createWeaponRigFromGltf(assets.ak47, vfx, 'ak47', maxAnisotropy, true);
  const g18 = createWeaponRigFromGltf(assets.glock18, vfx, 'glock18', maxAnisotropy, true);

  // Ocultar brazos en la vitrina de armería para inspeccionar el arma completa
  for (const rig of [ak, g18]) {
    ['LeftArm', 'RightArm', 'LeftSleeve', 'RightSleeve'].forEach((n) => {
      const obj = rig.group.getObjectByName(n);
      if (obj) obj.visible = false;
    });
  }
  g18.group.scale.setScalar(1.65);
  ak.group.scale.setScalar(1.15);

  armoryRig.add(ak.group, g18.group);
  g18.group.visible = false;

  return {
    ak47: ak,
    glock18: g18,
  };
}
