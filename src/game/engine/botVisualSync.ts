/**
 * Gestor visual de bots tácticos en Three.js.
 * Aplica skins tácticas de soldado (uniforme camuflado, chaleco, casco y rostro),
 * sincroniza animaciones NLA (Idle, Run, Shoot, Crouch, Prone, StandUp, Death)
 * y procesa eventos de combate emitidos por Rust WASM.
 */

import * as THREE from 'three';
import { cloneBlenderObject, type BlenderAssetBundle } from '../blenderAssetLoader';
import { soundEngine } from '../../audio/soundEngine';
import { triggerTacticalVibration } from '../mobileDeviceBridge';
import type { KillFeedItem } from '../types';
import type { BotInstanceRig } from './types';
import type { VfxPoolManager } from './vfxPool';
import { enhanceSoldierBotVisuals } from './pbrMaterialEnhancer';

export interface BotSyncCallbacks {
  onPlayerHurt: (damageFlash: number) => void;
  onKillFeed: (
    killer: string,
    victim: string,
    weapon: string,
    killerTeam: 'ally' | 'hostile',
    headshot: boolean
  ) => void;
}

export class BotVisualManager {
  private scene: THREE.Scene;
  private vfx: VfxPoolManager;
  private botRigs: Map<number, BotInstanceRig> = new Map();

  constructor(scene: THREE.Scene, vfx: VfxPoolManager) {
    this.scene = scene;
    this.vfx = vfx;
  }

  public clearAll(): void {
    this.botRigs.forEach((rig) => this.scene.remove(rig.group));
    this.botRigs.clear();
  }

  public updateShadows(shadowsEnabled: boolean): void {
    this.botRigs.forEach((rig) => {
      rig.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).castShadow = shadowsEnabled;
        }
      });
    });
  }

  private ensureBotRig(
    id: number,
    team: 0 | 1,
    assets: BlenderAssetBundle,
    shadowsEnabled: boolean,
    maxAnisotropy: number
  ): BotInstanceRig {
    const existing = this.botRigs.get(id);
    if (existing) return existing;

    const cloned = cloneBlenderObject(assets.soldierBot.scene);
    enhanceSoldierBotVisuals(cloned, team, shadowsEnabled, maxAnisotropy);

    const group = new THREE.Group();
    group.add(cloned);

    if (team === 0) {
      const markerGeo = new THREE.OctahedronGeometry(0.1, 0);
      const markerMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      const marker = new THREE.Mesh(markerGeo, markerMat);
      marker.position.set(0, 2.08, 0);
      group.add(marker);
    }

    const muzzleAnchor = cloned.getObjectByName('BotMuzzle') ?? cloned;
    const muzzleFlash = this.vfx.createMuzzleFlashGroup(0.36);
    muzzleFlash.visible = false;
    muzzleAnchor.add(muzzleFlash);

    const mixer = new THREE.AnimationMixer(cloned);
    const clips: Record<string, THREE.AnimationAction> = {};
    for (const clip of assets.soldierBot.animations) {
      const action = mixer.clipAction(clip);
      if (clip.name === 'Death' || clip.name === 'StandUp') {
        action.loop = THREE.LoopOnce;
        action.clampWhenFinished = clip.name === 'Death';
      } else {
        action.loop = THREE.LoopRepeat;
      }
      clips[clip.name] = action;
    }
    clips['Idle']?.play();

    this.scene.add(group);
    const rig: BotInstanceRig = {
      id,
      team,
      group,
      mixer,
      clips,
      currentAnim: 'Idle',
      posture: 'stand',
      standUpTimer: 0,
      muzzleFlash,
      muzzleTimer: 0,
    };
    this.botRigs.set(id, rig);
    return rig;
  }

  public syncFromWasm(
    botData: Float32Array,
    dt: number,
    assets: BlenderAssetBundle,
    shadowsEnabled: boolean,
    turnSpeedRad = 7.4,
    maxAnisotropy = 4
  ): void {
    const maxStep = Math.max(2.0, turnSpeedRad) * dt;
    for (let i = 0; i + 7 < botData.length; i += 8) {
      const id = Math.round(botData[i]);
      const team = (Math.round(botData[i + 1]) === 1 ? 1 : 0) as 0 | 1;
      const x = botData[i + 2];
      const y = botData[i + 3];
      const z = botData[i + 4];
      const targetYaw = botData[i + 5];
      const state = Math.round(botData[i + 6]);
      const hpOrDead = botData[i + 7];

      const isNew = !this.botRigs.has(id);
      const rig = this.ensureBotRig(id, team, assets, shadowsEnabled, maxAnisotropy);

      if (hpOrDead < -1.5) {
        if (rig.group.visible) rig.group.visible = false;
        continue;
      }

      if (!rig.group.visible) {
        rig.group.visible = true;
        rig.group.rotation.y = targetYaw;
        rig.posture = 'stand';
        rig.standUpTimer = 0;
      }
      rig.group.position.set(x, y, z);

      if (isNew) {
        rig.group.rotation.y = targetYaw;
      } else {
        let diff = targetYaw - rig.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) <= maxStep) {
          rig.group.rotation.y = targetYaw;
        } else {
          rig.group.rotation.y += Math.sign(diff) * maxStep;
        }
      }

      // Determinar postura táctica del bot: cuerpo a tierra si está muy herido cubriéndose,
      // agachado al abrir fuego sostenido o con vida media, y animación StandUp al levantarse.
      let targetPosture: 'stand' | 'crouch' | 'prone' = 'stand';
      if (state === 3) {
        targetPosture = 'stand';
      } else if (state === 2 && hpOrDead > 0 && hpOrDead < 30 && id % 2 === 0 && rig.clips['Prone']) {
        targetPosture = 'prone';
      } else if ((state === 2 || (state === 0 && hpOrDead > 0 && hpOrDead < 65)) && rig.clips['Crouch']) {
        targetPosture = 'crouch';
      }

      if (rig.posture !== 'stand' && targetPosture === 'stand' && state !== 3 && rig.clips['StandUp']) {
        rig.standUpTimer = 0.38;
      }
      rig.posture = targetPosture;
      if (rig.standUpTimer > 0) {
        rig.standUpTimer = Math.max(0, rig.standUpTimer - dt);
      }

      let desiredClip =
        state === 3 ? 'Death' : state === 2 ? 'Shoot' : state === 1 ? 'Run' : 'Idle';

      if (state !== 3) {
        if (rig.standUpTimer > 0 && rig.clips['StandUp']) {
          desiredClip = 'StandUp';
        } else if (targetPosture === 'prone' && rig.clips['Prone']) {
          desiredClip = 'Prone';
        } else if (targetPosture === 'crouch' && rig.clips['Crouch']) {
          desiredClip = 'Crouch';
        }
      }

      if (rig.currentAnim !== desiredClip) {
        rig.clips[rig.currentAnim]?.fadeOut(0.14);
        const nextAction = rig.clips[desiredClip] ?? rig.clips['Idle'];
        nextAction?.reset().fadeIn(0.14).play();
        rig.currentAnim = desiredClip;
      }

      const activeAction = rig.clips[rig.currentAnim];
      if (rig.currentAnim !== 'Death' || (activeAction && activeAction.isRunning())) {
        rig.mixer.update(dt);
      }

      if (rig.muzzleTimer > 0) {
        rig.muzzleTimer -= dt;
        if (rig.muzzleTimer <= 0) {
          rig.muzzleFlash.visible = false;
        }
      }
    }
  }

  public processEvents(
    events: Float32Array,
    botData: Float32Array,
    px: number,
    pz: number,
    playerYaw: number,
    playerAliveNow: boolean,
    callbacks: BotSyncCallbacks
  ): void {
    const rightX = Math.cos(playerYaw);
    const rightZ = -Math.sin(playerYaw);

    for (let i = 0; i + 7 < events.length; i += 8) {
      const evType = Math.round(events[i]);
      if (evType === 1) {
        const sx = events[i + 1];
        const sy = events[i + 2];
        const sz = events[i + 3];
        const ex = events[i + 4];
        const ey = events[i + 5];
        const ez = events[i + 6];
        const team = Math.round(events[i + 7]);

        this.vfx.spawnTracer(sx, sy, sz, ex, ey, ez);
        const dx = sx - px;
        const dz = sz - pz;
        const dist = Math.hypot(dx, dz);
        const pan = dist > 0.2 ? (dx * rightX + dz * rightZ) / dist : 0;
        soundEngine.playGunshot('rifle_762', dist, pan);

        let bestId = -1;
        let bestDistSq = 2.25;
        for (let j = 0; j + 7 < botData.length; j += 8) {
          if (Math.round(botData[j + 1]) !== team || botData[j + 7] < 0) continue;
          const bx = botData[j + 2];
          const bz = botData[j + 4];
          const d2 = (bx - sx) * (bx - sx) + (bz - sz) * (bz - sz);
          if (d2 < bestDistSq) {
            bestDistSq = d2;
            bestId = Math.round(botData[j]);
          }
        }
        if (bestId > 0) {
          const rig = this.botRigs.get(bestId);
          if (rig) {
            rig.muzzleFlash.visible = true;
            rig.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
            rig.muzzleTimer = 0.05;
          }
        }
      } else if (evType === 2) {
        callbacks.onPlayerHurt(0.9);
        soundEngine.playPlayerHurt();
        triggerTacticalVibration(32);

        if (!playerAliveNow) {
          const killerBotId = Math.round(events[i + 5]);
          const killerLabel = killerBotId > 0 ? `Hostil #${killerBotId}` : 'Escuadrón Hostil';
          callbacks.onKillFeed(killerLabel, 'TÚ', 'AK-47', 'hostile', false);
        }
      } else if (evType === 3) {
        const killerId = Math.round(events[i + 1]);
        const victimId = Math.round(events[i + 2]);
        const killerTeam = Math.round(events[i + 3]) === 0 ? 'ally' : 'hostile';
        const killerLabel = `${killerTeam === 'ally' ? 'Aliado' : 'Hostil'} #${killerId}`;
        const victimLabel = `${killerTeam === 'ally' ? 'Hostil' : 'Aliado'} #${victimId}`;
        callbacks.onKillFeed(killerLabel, victimLabel, 'AK-47', killerTeam, false);
      }
    }
  }
}

export function pushKillFeedEntry(
  feed: KillFeedItem[],
  nextId: number,
  killer: string,
  victim: string,
  weapon: string,
  killerTeam: 'ally' | 'hostile',
  headshot: boolean
): number {
  feed.unshift({
    id: nextId,
    killer,
    victim,
    weapon,
    killerTeam,
    headshot,
    timestamp: performance.now(),
  });
  if (feed.length > 4) {
    feed.length = 4;
  }
  return nextId + 1;
}
