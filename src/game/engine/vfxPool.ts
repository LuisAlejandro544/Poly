/**
 * Gestor de efectos visuales sin recolección de basura (Zero-GC) para el motor 3D.
 * Administra pools reutilizables de:
 * - Trazadoras balísticas.
 * - Partículas de impacto en muros/cuerpo.
 * - Ceniza/polvo flotante ambiental.
 * - Casquillos físicos eyectados desde Rust WASM.
 * - Textura procedural y planos cruzados para fogonazos (muzzle flash).
 */

import * as THREE from 'three';
import { cloneBlenderObject } from '../blenderAssetLoader';
import type { ImpactItem, TracerItem } from './types';

const _vecStart = new THREE.Vector3();
const _vecEnd = new THREE.Vector3();

export class VfxPoolManager {
  private scene: THREE.Scene;
  private tracers: TracerItem[] = [];
  private tracerCursor = 0;
  private activeTracerCount = 0;
  private impacts: ImpactItem[] = [];
  private impactCursor = 0;
  private activeImpactCount = 0;
  private casingMeshes: THREE.Object3D[] = [];
  private hasVisibleCasings = false;
  private dustPoints: THREE.Points | null = null;
  private muzzleFlashTexture: THREE.CanvasTexture | null = null;

  public maxVisibleCasings = 24;
  public maxVisibleTracers = 14;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.createPoolsAndAtmosphere();
  }

  private createPoolsAndAtmosphere(): void {
    const tracerGeo = new THREE.BoxGeometry(0.024, 0.024, 1.8);
    const tracerMat = new THREE.MeshBasicMaterial({
      color: 0xffd27d,
      transparent: true,
      opacity: 0.9,
    });
    for (let i = 0; i < 20; i++) {
      const mesh = new THREE.Mesh(tracerGeo, tracerMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.tracers.push({ mesh, life: 0, maxLife: 0.08 });
    }

    const impGeo = new THREE.BoxGeometry(0.07, 0.07, 0.07);
    const impMat = new THREE.MeshBasicMaterial({ color: 0xffa94d });
    for (let i = 0; i < 32; i++) {
      const mesh = new THREE.Mesh(impGeo, impMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.impacts.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0 });
    }

    const count = 180;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 70;
      positions[i * 3 + 1] = 0.4 + Math.random() * 9.0;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 70;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0xd8cab8,
      size: 0.14,
      transparent: true,
      opacity: 0.45,
    });
    this.dustPoints = new THREE.Points(pGeo, pMat);
    this.scene.add(this.dustPoints);
  }

  public initShellCasingPool(shellScene: THREE.Object3D): void {
    for (let i = 0; i < 48; i++) {
      const mesh = cloneBlenderObject(shellScene);
      mesh.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          m.castShadow = false;
          m.receiveShadow = false;
        }
      });
      mesh.visible = false;
      mesh.scale.setScalar(1.35);
      this.scene.add(mesh);
      this.casingMeshes.push(mesh);
    }
  }

  public applyQualityLimits(maxCasings: number, maxTracers: number, dustVisible: boolean): void {
    this.maxVisibleCasings = maxCasings;
    this.maxVisibleTracers = maxTracers;

    if (this.dustPoints) {
      this.dustPoints.visible = dustVisible;
    }

    for (let i = maxCasings; i < this.casingMeshes.length; i++) {
      this.casingMeshes[i].visible = false;
    }
    for (let i = maxTracers; i < this.tracers.length; i++) {
      if (this.tracers[i].life > 0) {
        this.activeTracerCount = Math.max(0, this.activeTracerCount - 1);
      }
      this.tracers[i].mesh.visible = false;
      this.tracers[i].life = 0;
    }
  }

  public updateAtmosphere(dt: number): void {
    if (this.dustPoints && this.dustPoints.visible) {
      this.dustPoints.rotation.y += dt * 0.012;
    }
    if (this.activeTracerCount > 0 || this.activeImpactCount > 0) {
      this.updateTracersAndImpacts(dt);
    }
  }

  public spawnTracer(sx: number, sy: number, sz: number, ex: number, ey: number, ez: number): void {
    const tracerPoolLimit = Math.max(1, Math.min(this.tracers.length, this.maxVisibleTracers));
    const t = this.tracers[this.tracerCursor % tracerPoolLimit];
    this.tracerCursor++;
    _vecStart.set(sx, sy, sz);
    _vecEnd.set(ex, ey, ez);
    const dist = _vecStart.distanceTo(_vecEnd);
    if (dist < 0.3) return;
    t.mesh.position.copy(_vecStart).lerp(_vecEnd, 0.5);
    t.mesh.lookAt(_vecEnd);
    t.mesh.scale.set(1, 1, Math.min(dist, 3.5));
    if (t.life <= 0) this.activeTracerCount++;
    t.mesh.visible = true;
    t.life = t.maxLife;
  }

  public spawnImpactBurst(x: number, y: number, z: number, colorHex: number): void {
    for (let k = 0; k < 4; k++) {
      const p = this.impacts[this.impactCursor % this.impacts.length];
      this.impactCursor++;
      p.mesh.position.set(x, y, z);
      (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
      p.vx = (Math.random() - 0.5) * 3.5;
      p.vy = 1.0 + Math.random() * 2.5;
      p.vz = (Math.random() - 0.5) * 3.5;
      if (p.life <= 0) this.activeImpactCount++;
      p.life = 0.24;
      p.mesh.visible = true;
    }
  }

  private updateTracersAndImpacts(dt: number): void {
    if (this.activeTracerCount > 0) {
      for (const t of this.tracers) {
        if (t.life > 0) {
          t.life -= dt;
          if (t.life <= 0) {
            t.mesh.visible = false;
            this.activeTracerCount = Math.max(0, this.activeTracerCount - 1);
          }
        }
      }
    }
    if (this.activeImpactCount > 0) {
      for (const p of this.impacts) {
        if (p.life > 0) {
          p.life -= dt;
          p.vy -= 12 * dt;
          p.mesh.position.x += p.vx * dt;
          p.mesh.position.y += p.vy * dt;
          p.mesh.position.z += p.vz * dt;
          if (p.life <= 0) {
            p.mesh.visible = false;
            this.activeImpactCount = Math.max(0, this.activeImpactCount - 1);
          }
        }
      }
    }
  }

  public syncCasings(data: Float32Array): void {
    const limit = Math.min(this.casingMeshes.length, this.maxVisibleCasings);
    let anyActive = false;
    for (let i = 0; i < limit; i++) {
      const base = i * 7;
      if (data[base] > 0.5) {
        anyActive = true;
        break;
      }
    }
    if (!anyActive && !this.hasVisibleCasings) {
      return;
    }

    for (let i = 0; i < this.casingMeshes.length; i++) {
      const mesh = this.casingMeshes[i];
      if (i >= limit) {
        if (mesh.visible) mesh.visible = false;
        continue;
      }
      const base = i * 7;
      const active = data[base] > 0.5;
      if (mesh.visible !== active) {
        mesh.visible = active;
      }
      if (active) {
        mesh.position.set(data[base + 1], data[base + 2], data[base + 3]);
        mesh.rotation.set(data[base + 4], data[base + 5], data[base + 6]);
      }
    }
    this.hasVisibleCasings = anyActive;
  }

  /**
   * Genera y cachea una textura procedural de fogonazo radial en estrella con bordes transparentes.
   */
  private getMuzzleFlashTexture(): THREE.CanvasTexture {
    if (this.muzzleFlashTexture) return this.muzzleFlashTexture;

    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const cx = size / 2;
      const cy = size / 2;
      ctx.clearRect(0, 0, size, size);

      const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, size * 0.44);
      glow.addColorStop(0.0, 'rgba(255, 252, 232, 0.98)');
      glow.addColorStop(0.22, 'rgba(255, 210, 110, 0.85)');
      glow.addColorStop(0.52, 'rgba(255, 115, 25, 0.35)');
      glow.addColorStop(1.0, 'rgba(255, 70, 0, 0.0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.44, 0, Math.PI * 2);
      ctx.fill();

      const spikes = 8;
      for (let i = 0; i < spikes; i++) {
        const angle = (i / spikes) * Math.PI * 2;
        const len = i % 2 === 0 ? size * 0.46 : size * 0.34;
        const spread = i % 2 === 0 ? 0.17 : 0.13;
        const tipX = cx + Math.cos(angle) * len;
        const tipY = cy + Math.sin(angle) * len;
        const grad = ctx.createLinearGradient(cx, cy, tipX, tipY);
        grad.addColorStop(0.0, 'rgba(255, 250, 220, 0.98)');
        grad.addColorStop(0.45, 'rgba(255, 165, 45, 0.78)');
        grad.addColorStop(1.0, 'rgba(255, 80, 0, 0.0)');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(
          cx + Math.cos(angle - spread) * (size * 0.1),
          cy + Math.sin(angle - spread) * (size * 0.1)
        );
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(
          cx + Math.cos(angle + spread) * (size * 0.1),
          cy + Math.sin(angle + spread) * (size * 0.1)
        );
        ctx.closePath();
        ctx.fill();
      }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    this.muzzleFlashTexture = texture;
    return texture;
  }

  /**
   * Construye un conjunto de planos cruzados con la textura radial de fogonazo.
   */
  public createMuzzleFlashGroup(size: number): THREE.Group {
    const group = new THREE.Group();
    const flashMat = new THREE.MeshBasicMaterial({
      map: this.getMuzzleFlashTexture(),
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      alphaTest: 0.01,
      side: THREE.DoubleSide,
    });

    const p1 = new THREE.Mesh(new THREE.PlaneGeometry(size, size), flashMat);
    const p2 = new THREE.Mesh(new THREE.PlaneGeometry(size * 1.12, size * 0.78), flashMat);
    p2.rotation.y = Math.PI / 2;
    p2.position.z = -size * 0.25;
    const p3 = new THREE.Mesh(new THREE.PlaneGeometry(size * 0.85, size * 0.78), flashMat);
    p3.rotation.x = Math.PI / 2;
    p3.position.z = -size * 0.22;

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(size * 0.085, 8, 8),
      new THREE.MeshBasicMaterial({
        color: 0xfff5d6,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    group.add(p1, p2, p3, core);
    return group;
  }

  public dispose(): void {
    this.muzzleFlashTexture?.dispose();
    this.muzzleFlashTexture = null;
  }
}
