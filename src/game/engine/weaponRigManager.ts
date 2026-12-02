/**
 * Gestor extensible de modelos 3D de armas en primera persona y vitrina de Armería.
 * Construye dinámicamente los rigs para cualquier arma declarada en `weapons.lua`,
 * con AnimationMixer, clips NLA (Idle, Fire, Reload, Draw, Holster), boca y fogonazos.
 */

import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { cloneBlenderObject, type BlenderAssetBundle } from '../blenderAssetLoader';
import { sortWeaponOrder, type WeaponId, type WeaponSpec } from '../../lua/luaRuntime';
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
    } else if (clip.name === 'Holster') {
      action.loop = THREE.LoopOnce;
      action.clampWhenFinished = true;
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

function resolveGltfForWeapon(assets: BlenderAssetBundle, spec: WeaponSpec): GLTF | null {
  if (assets.weaponsByUrl[spec.modelUrl]) {
    return assets.weaponsByUrl[spec.modelUrl];
  }
  const firstLoaded = Object.values(assets.weaponsByUrl)[0];
  return firstLoaded ?? null;
}

export function buildFirstPersonWeaponRigs(
  assets: BlenderAssetBundle,
  weaponsSpec: Record<WeaponId, WeaponSpec>,
  weaponAnchor: THREE.Group,
  vfx: VfxPoolManager,
  maxAnisotropy = 4
): Record<WeaponId, WeaponInstanceRig> {
  const orderedIds = sortWeaponOrder(weaponsSpec);
  const rigs: Record<WeaponId, WeaponInstanceRig> = {};

  orderedIds.forEach((id, idx) => {
    const spec = weaponsSpec[id];
    const gltf = resolveGltfForWeapon(assets, spec);
    if (!gltf) return;
    const rig = createWeaponRigFromGltf(gltf, vfx, id, maxAnisotropy, false);
    weaponAnchor.add(rig.group);
    rig.group.visible = idx === 0;
    rigs[id] = rig;
  });

  return rigs;
}

export function buildArmoryShowcaseRigs(
  assets: BlenderAssetBundle,
  weaponsSpec: Record<WeaponId, WeaponSpec>,
  armoryRig: THREE.Group,
  vfx: VfxPoolManager,
  maxAnisotropy = 4
): Record<WeaponId, WeaponInstanceRig> {
  const orderedIds = sortWeaponOrder(weaponsSpec);
  const rigs: Record<WeaponId, WeaponInstanceRig> = {};

  orderedIds.forEach((id, idx) => {
    const spec = weaponsSpec[id];
    const gltf = resolveGltfForWeapon(assets, spec);
    if (!gltf) return;
    const rig = createWeaponRigFromGltf(gltf, vfx, id, maxAnisotropy, true);

    ['LeftArm', 'RightArm', 'LeftSleeve', 'RightSleeve'].forEach((n) => {
      const obj = rig.group.getObjectByName(n);
      if (obj) obj.visible = false;
    });

    rig.group.scale.setScalar(spec.armoryScale || 1.4);
    armoryRig.add(rig.group);
    rig.group.visible = idx === 0;
    rigs[id] = rig;
  });

  return rigs;
}
