/**
 * Controlador de entradas unificado (teclado, ratón, PointerLock, resize y controles táctiles).
 * Mantiene los listeners globales aislados del bucle principal del motor 3D.
 */

import * as THREE from 'three';
import { getNextWeaponId } from '../rules';
import type { WeaponId } from '../../lua/luaRuntime';
import type { ScreenState, VirtualInputState } from '../types';
import { soundEngine } from '../../audio/soundEngine';

export interface InputControllerHost {
  getScreenState: () => ScreenState;
  getActiveWeaponId: () => WeaponId;
  getTouchMode: () => 'auto' | 'always' | 'off';
  getCanvasElement: () => HTMLCanvasElement;
  getMountElement: () => HTMLElement;
  setScreenState: (next: ScreenState) => void;
  requestPointerLock: () => void;
  applyLookDelta: (dx: number, dy: number) => void;
  onResize: (width: number, height: number) => void;
}

export class FpsInputController {
  public keys = new Set<string>();
  public mouseFireDown = false;
  public mouseAdsDown = false;
  public pointerLocked = false;
  public virtualInput: VirtualInputState = {
    moveX: 0,
    moveY: 0,
    sprint: false,
    jumpQueued: false,
    firing: false,
    ads: false,
    reloadQueued: false,
    switchWeaponQueued: null,
  };

  private mouseDragLooking = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private cleanupListeners: () => void = () => {};

  constructor(host: InputControllerHost) {
    this.bind(host);
  }

  public clearCombatInputs(): void {
    this.keys.clear();
    this.mouseFireDown = false;
    this.mouseAdsDown = false;
    this.virtualInput.firing = false;
    this.virtualInput.ads = false;
  }

  public setVirtualInput(patch: Partial<VirtualInputState>): void {
    Object.assign(this.virtualInput, patch);
  }

  public readMovementAxes(): { moveFwd: number; moveRight: number; sprint: boolean } {
    let moveFwd = this.virtualInput.moveY;
    let moveRight = this.virtualInput.moveX;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveFwd += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveFwd -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;

    return {
      moveFwd: THREE.MathUtils.clamp(moveFwd, -1, 1),
      moveRight: THREE.MathUtils.clamp(moveRight, -1, 1),
      sprint:
        this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight') ||
        this.virtualInput.sprint,
    };
  }

  private bind(host: InputControllerHost): void {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const code = e.code;
      const screen = host.getScreenState();

      if (screen === 'playing') {
        if (code === 'Escape' || code === 'KeyP') {
          host.setScreenState('paused');
          return;
        }
        if (code === 'KeyR') {
          this.virtualInput.reloadQueued = true;
        } else if (code === 'Digit1') {
          this.virtualInput.switchWeaponQueued = 'ak47';
        } else if (code === 'Digit2') {
          this.virtualInput.switchWeaponQueued = 'glock18';
        } else if (code === 'KeyQ') {
          this.virtualInput.switchWeaponQueued = getNextWeaponId(host.getActiveWeaponId());
        } else if (code === 'Space') {
          this.virtualInput.jumpQueued = true;
        }
      } else if (screen === 'paused' && (code === 'Escape' || code === 'KeyP')) {
        host.setScreenState('playing');
        return;
      }

      this.keys.add(code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    const onBlur = () => {
      this.keys.clear();
      this.mouseFireDown = false;
      this.mouseAdsDown = false;
      this.mouseDragLooking = false;
    };

    const onPointerLockChange = () => {
      this.pointerLocked = document.pointerLockElement === host.getCanvasElement();
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.target !== host.getCanvasElement()) return;
      soundEngine.unlock();
      const screen = host.getScreenState();
      if (screen === 'armory') {
        this.mouseDragLooking = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        return;
      }
      if (screen !== 'playing') return;

      if (!this.pointerLocked && host.getTouchMode() !== 'always') {
        host.requestPointerLock();
      }
      if (e.button === 0) {
        this.mouseFireDown = true;
        this.mouseDragLooking = !this.pointerLocked;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      } else if (e.button === 2) {
        this.mouseAdsDown = true;
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) {
        this.mouseFireDown = false;
        this.mouseDragLooking = false;
      } else if (e.button === 2) {
        this.mouseAdsDown = false;
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (host.getScreenState() === 'playing' && this.pointerLocked) {
        if (Math.abs(e.movementX) > 160 || Math.abs(e.movementY) > 160) return;
        host.applyLookDelta(e.movementX, e.movementY);
      } else if (this.mouseDragLooking) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        host.applyLookDelta(dx, dy);
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      if (host.getScreenState() === 'playing') e.preventDefault();
    };

    const onResize = () => {
      const mount = host.getMountElement();
      const w = mount.clientWidth || window.innerWidth;
      const h = Math.max(1, mount.clientHeight || window.innerHeight);
      host.onResize(w, h);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onBlur);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('resize', onResize);

    this.cleanupListeners = () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onBlur);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('resize', onResize);
    };
  }

  public dispose(): void {
    this.cleanupListeners();
  }
}
