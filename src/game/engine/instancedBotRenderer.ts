/**
 * Renderizador instanciado de alto rendimiento para hasta 128 soldados en Guerra de Trincheras (64 vs 64)
 * y banderas 3D de captura de sector.
 *
 * Características:
 * - Cero asignaciones por frame (reutiliza matrices/cuaterniones scratch).
 * - Uniformes tácticos diferenciados por bando (Defensor vs Invasor) + visor aliado/hostil.
 * - Siluetas visibles de armas distintas por bot (AK-47, MP40, AWM .338, MG42, Glock 18).
 * - Animación procedural de marcha en piernas, retroceso al disparar y caída al ser abatido.
 */

import * as THREE from 'three';
import type { ConquestBotEntity } from '../trenchWarfareEngine';
import type { ConquestFaction, SectorState } from '../types';
import { getSharedPbrTextures } from './pbrMaterialEnhancer';

const MAX_BOTS = 132;
const ZERO_SCALE = new THREE.Vector3(0, 0, 0);

interface SectorFlagVisual {
  pole: THREE.Mesh;
  banner: THREE.Mesh;
  bannerMat: THREE.MeshStandardMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
}

export class InstancedConquestVisuals {
  public readonly group = new THREE.Group();

  private readonly torsoMesh: THREE.InstancedMesh;
  private readonly vestMesh: THREE.InstancedMesh;
  private readonly helmetMesh: THREE.InstancedMesh;
  private readonly visorMesh: THREE.InstancedMesh;
  private readonly headMesh: THREE.InstancedMesh;
  private readonly legLMesh: THREE.InstancedMesh;
  private readonly legRMesh: THREE.InstancedMesh;

  private readonly weaponMeshes: Record<'ak47' | 'mp40' | 'awm' | 'mg42' | 'glock18', THREE.InstancedMesh>;
  private readonly sectorFlags: SectorFlagVisual[] = [];

  // Scratch transform objects (cero GC en bucle 60fps)
  private readonly _mat = new THREE.Matrix4();
  private readonly _pos = new THREE.Vector3();
  private readonly _quat = new THREE.Quaternion();
  private readonly _euler = new THREE.Euler();
  private readonly _scale = new THREE.Vector3(1, 1, 1);
  private readonly _color = new THREE.Color();

  constructor(maxAnisotropy: number, shadowsEnabled: boolean) {
    const tex = getSharedPbrTextures(maxAnisotropy);

    const matUniform = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.camoAlly,
      roughness: 0.86,
      metalness: 0.04,
      envMapIntensity: 0.72,
    });
    const matVest = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.kevlarCordura,
      roughness: 0.76,
      metalness: 0.08,
      envMapIntensity: 0.78,
    });
    const matHelmet = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.polymerStipple,
      roughness: 0.65,
      metalness: 0.16,
      envMapIntensity: 0.85,
    });
    const matVisor = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x111111,
      emissiveIntensity: 0.45,
      roughness: 0.22,
      metalness: 0.8,
    });
    const matSkin = new THREE.MeshStandardMaterial({
      color: 0xb9896c,
      roughness: 0.7,
      metalness: 0.0,
    });
    const matWeaponDark = new THREE.MeshStandardMaterial({
      color: 0x242830,
      map: tex.brushedSteel,
      roughness: 0.36,
      metalness: 0.84,
      envMapIntensity: 1.25,
    });
    const matWeaponWood = new THREE.MeshStandardMaterial({
      color: 0x6b3a20,
      roughness: 0.56,
      metalness: 0.15,
    });
    const matWeaponSniper = new THREE.MeshStandardMaterial({
      color: 0x455432,
      roughness: 0.52,
      metalness: 0.25,
    });

    const mkInst = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      count = MAX_BOTS,
      castShadow = false
    ) => {
      const m = new THREE.InstancedMesh(geo, mat, count);
      m.frustumCulled = false;
      m.castShadow = castShadow;
      m.receiveShadow = true;
      m.count = 0;
      this.group.add(m);
      return m;
    };

    this.torsoMesh = mkInst(new THREE.BoxGeometry(0.46, 0.58, 0.26), matUniform, MAX_BOTS, shadowsEnabled);
    this.vestMesh = mkInst(new THREE.BoxGeometry(0.50, 0.44, 0.30), matVest, MAX_BOTS, false);
    this.headMesh = mkInst(new THREE.BoxGeometry(0.24, 0.25, 0.24), matSkin, MAX_BOTS, false);
    this.helmetMesh = mkInst(new THREE.BoxGeometry(0.28, 0.16, 0.29), matHelmet, MAX_BOTS, false);
    this.visorMesh = mkInst(new THREE.BoxGeometry(0.22, 0.07, 0.04), matVisor, MAX_BOTS, false);
    this.legLMesh = mkInst(new THREE.BoxGeometry(0.18, 0.72, 0.20), matUniform, MAX_BOTS, false);
    this.legRMesh = mkInst(new THREE.BoxGeometry(0.18, 0.72, 0.20), matUniform, MAX_BOTS, false);

    // Modelos diferenciados por tipo de arma en las manos del bot
    this.weaponMeshes = {
      ak47: mkInst(new THREE.BoxGeometry(0.06, 0.14, 0.84), matWeaponWood, MAX_BOTS, false),
      mp40: mkInst(new THREE.BoxGeometry(0.055, 0.16, 0.62), matWeaponDark, MAX_BOTS, false),
      awm: mkInst(new THREE.BoxGeometry(0.065, 0.14, 1.12), matWeaponSniper, MAX_BOTS, false),
      mg42: mkInst(new THREE.BoxGeometry(0.095, 0.17, 1.06), matWeaponDark, MAX_BOTS, false),
      glock18: mkInst(new THREE.BoxGeometry(0.045, 0.12, 0.28), matWeaponDark, MAX_BOTS, false),
    };
  }

  public initSectorFlags(sectors: readonly SectorState[]): void {
    for (const f of this.sectorFlags) {
      this.group.remove(f.pole, f.banner, f.ring);
      f.pole.geometry.dispose();
      f.banner.geometry.dispose();
      f.bannerMat.dispose();
      f.ring.geometry.dispose();
      f.ringMat.dispose();
    }
    this.sectorFlags.length = 0;

    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b424b, metalness: 0.8, roughness: 0.35 });
    for (const s of sectors) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 7.2, 8), poleMat);
      pole.position.set(s.x, 3.5, s.z);
      this.group.add(pole);

      const bannerMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x111111,
        emissiveIntensity: 0.35,
        roughness: 0.75,
        side: THREE.DoubleSide,
      });
      const banner = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.25, 0.08), bannerMat);
      banner.position.set(s.x + 1.15, 6.2, s.z);
      this.group.add(banner);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(s.radius - 0.55, s.radius, 36), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(s.x, 0.14, s.z);
      this.group.add(ring);

      this.sectorFlags.push({ pole, banner, bannerMat, ring, ringMat });
    }
  }

  public sync(
    bots: readonly ConquestBotEntity[],
    playerFaction: ConquestFaction,
    sectors: readonly SectorState[],
    timeSec: number
  ): void {
    const count = Math.min(MAX_BOTS, bots.length);
    this.torsoMesh.count = count;
    this.vestMesh.count = count;
    this.headMesh.count = count;
    this.helmetMesh.count = count;
    this.visorMesh.count = count;
    this.legLMesh.count = count;
    this.legRMesh.count = count;

    let akCount = 0;
    let mpCount = 0;
    let awmCount = 0;
    let mgCount = 0;
    let glockCount = 0;

    for (let i = 0; i < count; i++) {
      const bot = bots[i];
      const isAlly = bot.faction === playerFaction;

      if (!bot.alive && bot.deathFall >= 0.98) {
        this._mat.compose(this._pos.set(0, -40, 0), this._quat.identity(), ZERO_SCALE);
        this.torsoMesh.setMatrixAt(i, this._mat);
        this.vestMesh.setMatrixAt(i, this._mat);
        this.headMesh.setMatrixAt(i, this._mat);
        this.helmetMesh.setMatrixAt(i, this._mat);
        this.visorMesh.setMatrixAt(i, this._mat);
        this.legLMesh.setMatrixAt(i, this._mat);
        this.legRMesh.setMatrixAt(i, this._mat);
        continue;
      }

      const fallPitch = !bot.alive ? -bot.deathFall * 1.45 : 0;
      const dropY = !bot.alive ? -bot.deathFall * 0.72 : -bot.stanceOffset;
      const stride = bot.alive ? Math.sin(bot.walkPhase) * 0.42 * (Math.hypot(bot.vx, bot.vz) > 0.2 ? 1 : 0) : 0;

      // Colores diferenciados: Defensor verde oliva táctico / Invasor gris pizarra anfibio
      this._color.setHex(bot.faction === 'defender' ? 0x627858 : 0x5d646b);
      this.torsoMesh.setColorAt(i, this._color);
      this.legLMesh.setColorAt(i, this._color);
      this.legRMesh.setColorAt(i, this._color);

      this._color.setHex(bot.faction === 'defender' ? 0x3f4e39 : 0x3b3833);
      this.vestMesh.setColorAt(i, this._color);
      this.helmetMesh.setColorAt(i, this._color);

      // Visor identifica claramente Aliado (cyan) vs Hostil (rojo)
      this._color.setHex(isAlly ? 0x38bdf8 : 0xf43f5e);
      this.visorMesh.setColorAt(i, this._color);

      this._scale.set(1, 1, 1);

      // Torso & chaleco
      this._euler.set(fallPitch, bot.yaw, 0, 'YXZ');
      this._quat.setFromEuler(this._euler);
      this._pos.set(bot.x, bot.y + 1.04 + dropY, bot.z);
      this._mat.compose(this._pos, this._quat, this._scale);
      this.torsoMesh.setMatrixAt(i, this._mat);
      this.vestMesh.setMatrixAt(i, this._mat);

      // Cabeza y casco
      this._pos.set(bot.x, bot.y + 1.48 + dropY, bot.z);
      this._mat.compose(this._pos, this._quat, this._scale);
      this.headMesh.setMatrixAt(i, this._mat);

      this._pos.set(bot.x, bot.y + 1.56 + dropY, bot.z);
      this._mat.compose(this._pos, this._quat, this._scale);
      this.helmetMesh.setMatrixAt(i, this._mat);

      // Visor al frente (-Z local)
      const fwdX = -Math.sin(bot.yaw);
      const fwdZ = -Math.cos(bot.yaw);
      const rightX = Math.cos(bot.yaw);
      const rightZ = -Math.sin(bot.yaw);

      if (bot.alive) {
        this._pos.set(bot.x + fwdX * 0.13, bot.y + 1.49 + dropY, bot.z + fwdZ * 0.13);
        this._mat.compose(this._pos, this._quat, this._scale);
        this.visorMesh.setMatrixAt(i, this._mat);
      } else {
        this._mat.compose(this._pos.set(0, -40, 0), this._quat, ZERO_SCALE);
        this.visorMesh.setMatrixAt(i, this._mat);
      }

      // Piernas con paso animado
      this._euler.set(stride + fallPitch * 0.5, bot.yaw, 0, 'YXZ');
      this._quat.setFromEuler(this._euler);
      this._pos.set(bot.x - rightX * 0.11, bot.y + 0.36 + dropY * 0.5, bot.z - rightZ * 0.11);
      this._mat.compose(this._pos, this._quat, this._scale);
      this.legLMesh.setMatrixAt(i, this._mat);

      this._euler.set(-stride + fallPitch * 0.5, bot.yaw, 0, 'YXZ');
      this._quat.setFromEuler(this._euler);
      this._pos.set(bot.x + rightX * 0.11, bot.y + 0.36 + dropY * 0.5, bot.z + rightZ * 0.11);
      this._mat.compose(this._pos, this._quat, this._scale);
      this.legRMesh.setMatrixAt(i, this._mat);

      // Arma equipada en manos (visible según weaponId asignado al bot)
      if (bot.alive) {
        this._euler.set(bot.firingFlashTimer > 0 ? 0.08 : 0, bot.yaw, 0, 'YXZ');
        this._quat.setFromEuler(this._euler);
        this._pos.set(
          bot.x + rightX * 0.21 + fwdX * 0.32,
          bot.y + 1.15 + dropY,
          bot.z + rightZ * 0.21 + fwdZ * 0.32
        );
        this._mat.compose(this._pos, this._quat, this._scale);

        if (bot.weaponId === 'mg42') {
          this.weaponMeshes.mg42.setMatrixAt(mgCount++, this._mat);
        } else if (bot.weaponId === 'awm') {
          this.weaponMeshes.awm.setMatrixAt(awmCount++, this._mat);
        } else if (bot.weaponId === 'mp40') {
          this.weaponMeshes.mp40.setMatrixAt(mpCount++, this._mat);
        } else if (bot.weaponId === 'glock18') {
          this.weaponMeshes.glock18.setMatrixAt(glockCount++, this._mat);
        } else {
          this.weaponMeshes.ak47.setMatrixAt(akCount++, this._mat);
        }
      }
    }

    this.weaponMeshes.ak47.count = akCount;
    this.weaponMeshes.mp40.count = mpCount;
    this.weaponMeshes.awm.count = awmCount;
    this.weaponMeshes.mg42.count = mgCount;
    this.weaponMeshes.glock18.count = glockCount;

    this.markDirty(this.torsoMesh);
    this.markDirty(this.vestMesh);
    this.markDirty(this.headMesh);
    this.markDirty(this.helmetMesh);
    this.markDirty(this.visorMesh);
    this.markDirty(this.legLMesh);
    this.markDirty(this.legRMesh);
    this.markDirty(this.weaponMeshes.ak47);
    this.markDirty(this.weaponMeshes.mp40);
    this.markDirty(this.weaponMeshes.awm);
    this.markDirty(this.weaponMeshes.mg42);
    this.markDirty(this.weaponMeshes.glock18);

    // Banderas de captura 3D
    for (let s = 0; s < this.sectorFlags.length && s < sectors.length; s++) {
      const vis = this.sectorFlags[s];
      const sec = sectors[s];
      const allyControlled = sec.owner === playerFaction;
      const neutral = sec.owner === 'neutral';
      const hex = sec.lockedUncapturable
        ? (allyControlled ? 0x38bdf8 : 0xf97316)
        : neutral
          ? 0xe2e8f0
          : allyControlled
            ? 0x22c55e
            : 0xef4444;

      vis.bannerMat.color.setHex(hex);
      vis.bannerMat.emissive.setHex(hex);
      vis.ringMat.color.setHex(hex);
      const lift = 3.2 + Math.abs(sec.captureProgress) * 3.1;
      vis.banner.position.y = lift;
      vis.banner.rotation.y = Math.sin(timeSec * 2.4 + s) * 0.14;
    }
  }

  private markDirty(mesh: THREE.InstancedMesh): void {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  public dispose(): void {
    const meshes = [
      this.torsoMesh,
      this.vestMesh,
      this.headMesh,
      this.helmetMesh,
      this.visorMesh,
      this.legLMesh,
      this.legRMesh,
      ...Object.values(this.weaponMeshes),
    ];
    for (const m of meshes) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    for (const f of this.sectorFlags) {
      f.pole.geometry.dispose();
      f.banner.geometry.dispose();
      f.bannerMat.dispose();
      f.ring.geometry.dispose();
      f.ringMat.dispose();
    }
  }
}
