/**
 * Tipos internos compartidos por los submódulos del motor 3D (`src/game/engine/`).
 * Define las estructuras de instancias de armas, bots, trazadoras balísticas e impactos.
 */

import type * as THREE from 'three';

export interface WeaponInstanceRig {
  group: THREE.Group;
  mixer: THREE.AnimationMixer;
  clips: Record<string, THREE.AnimationAction>;
  muzzlePoint: THREE.Object3D;
  ejectionPort: THREE.Object3D;
  muzzleFlashGroup: THREE.Group;
}

export interface BotInstanceRig {
  id: number;
  team: 0 | 1;
  group: THREE.Group;
  mixer: THREE.AnimationMixer;
  clips: Record<string, THREE.AnimationAction>;
  currentAnim: string;
  posture: 'stand' | 'crouch' | 'prone';
  standUpTimer: number;
  muzzleFlash: THREE.Group;
  muzzleTimer: number;
}

export interface TracerItem {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

export interface ImpactItem {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}
