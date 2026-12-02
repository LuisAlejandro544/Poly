/**
 * Motor de audio basado en muestras reales (.ogg CC0) decodificadas con Web Audio API.
 * Soporta perfiles de sonido extensibles (rifle_762, smg_9mm, sniper_338, pistol_9mm)
 * con atenuación por distancia y paneo estéreo posicional 3D.
 */

import { loadActiveAlphaReleaseBinary } from '../game/alphaReleaseUpdater';

export type SoundEffectKey =
  | 'ak47_shot'
  | 'pistol_9mm_shot'
  | 'ak47_reload'
  | 'pistol_reload'
  | 'ak47_click'
  | 'casing_clink'
  | 'hit_body'
  | 'headshot_ping'
  | 'player_hurt'
  | 'footstep_01'
  | 'footstep_02'
  | 'ui_click';

const SOUND_PATHS: Record<SoundEffectKey, string> = {
  ak47_shot: '/audio/ak47_shot.ogg',
  pistol_9mm_shot: '/audio/pistol_9mm_shot.ogg',
  ak47_reload: '/audio/ak47_reload.ogg',
  pistol_reload: '/audio/pistol_reload.ogg',
  ak47_click: '/audio/ak47_click.ogg',
  casing_clink: '/audio/casing_clink.ogg',
  hit_body: '/audio/hit_body.ogg',
  headshot_ping: '/audio/headshot_ping.ogg',
  player_hurt: '/audio/player_hurt.ogg',
  footstep_01: '/audio/footstep_01.ogg',
  footstep_02: '/audio/footstep_02.ogg',
  ui_click: '/audio/ui_click.ogg',
};

class TacticalSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private rawBuffers = new Map<SoundEffectKey, ArrayBuffer>();
  private decodedBuffers = new Map<SoundEffectKey, AudioBuffer>();
  private fetchPromise: Promise<void> | null = null;
  private decodePromise: Promise<void> | null = null;
  private muted = false;
  private volume = 0.75;
  private stepParity = false;

  private ensureContext(): AudioContext | null {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * Descarga y almacena los archivos .ogg en memoria para decodificación instantánea.
   */
  public async preloadSounds(): Promise<void> {
    if (!this.fetchPromise) {
      this.fetchPromise = (async () => {
        const entries = Object.entries(SOUND_PATHS) as Array<[SoundEffectKey, string]>;
        await Promise.all(
          entries.map(async ([key, url]) => {
            try {
              const overrideBytes = await loadActiveAlphaReleaseBinary(`audio/${key}.ogg`);
              if (overrideBytes) {
                this.rawBuffers.set(key, overrideBytes.slice().buffer);
                return;
              }
              const res = await fetch(url);
              if (!res.ok) return;
              const arr = await res.arrayBuffer();
              this.rawBuffers.set(key, arr);
            } catch {
              // Ignorar error de red puntual para no bloquear la carga del motor
            }
          })
        );
      })();
    }
    await this.fetchPromise;
    await this.decodePendingBuffers();
  }

  public async reloadSoundsWithAlphaOverrides(): Promise<void> {
    this.fetchPromise = null;
    this.rawBuffers.clear();
    this.decodedBuffers.clear();
    await this.preloadSounds();
  }

  private async decodePendingBuffers(): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx || this.rawBuffers.size === 0) return;

    if (!this.decodePromise) {
      this.decodePromise = (async () => {
        const tasks: Array<Promise<void>> = [];
        this.rawBuffers.forEach((raw, key) => {
          if (this.decodedBuffers.has(key)) return;
          const copy = raw.slice(0);
          tasks.push(
            ctx
              .decodeAudioData(copy)
              .then((decoded) => {
                this.decodedBuffers.set(key, decoded);
              })
              .catch(() => {})
          );
        });
        await Promise.all(tasks);
      })().finally(() => {
        this.decodePromise = null;
      });
    }
    await this.decodePromise;
  }

  public unlock() {
    this.ensureContext();
    void this.preloadSounds();
  }

  public suspendForBackground() {
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {});
    }
  }

  public resumeFromBackground() {
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  private playBuffer(
    key: SoundEffectKey,
    options: {
      gain?: number;
      playbackRate?: number;
      delaySec?: number;
      pan?: number;
      maxDurationSec?: number;
    } = {}
  ) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const buffer = this.decodedBuffers.get(key);
    if (!buffer) {
      if (this.rawBuffers.size > 0) {
        void this.decodePendingBuffers();
      } else {
        void this.preloadSounds();
      }
      return;
    }

    const now = ctx.currentTime + (options.delaySec ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = options.playbackRate ?? 1.0;

    const gainNode = ctx.createGain();
    gainNode.gain.value = options.gain ?? 1.0;

    if (typeof options.pan === 'number' && Math.abs(options.pan) > 0.02 && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, options.pan));
      src.connect(gainNode).connect(panner).connect(this.masterGain);
    } else {
      src.connect(gainNode).connect(this.masterGain);
    }

    if (options.maxDurationSec && options.maxDurationSec > 0) {
      src.start(now, 0, options.maxDurationSec);
    } else {
      src.start(now);
    }
  }

  /**
   * Disparo real según perfil balístico extensible (AK-47 7.62mm, MP40 9mm, AWM .338, Glock 18 9mm)
   * con atenuación 3D y paneo estéreo.
   */
  public playGunshot(profile: string, distance = 0, pan = 0) {
    const attenuation = distance <= 1 ? 1.0 : Math.max(0.05, 1 / (1 + distance * 0.13));
    if (attenuation <= 0.06) return;

    const stereoPan = distance <= 1 ? 0 : pan;

    if (profile === 'sniper_338') {
      // Estruendo grave de .338 Lapua + ciclo metálico de cerrojo manual
      this.playBuffer('ak47_shot', {
        gain: 1.08 * attenuation,
        playbackRate: 0.66 + Math.random() * 0.04,
        pan: stereoPan,
      });
      this.playBuffer('pistol_9mm_shot', {
        gain: 0.42 * attenuation,
        playbackRate: 0.56,
        pan: stereoPan,
      });
      if (distance <= 1) {
        this.playBuffer('ak47_click', {
          gain: 0.36,
          playbackRate: 0.86,
          delaySec: 0.38,
          maxDurationSec: 0.22,
        });
        this.playBuffer('casing_clink', {
          gain: 0.16,
          playbackRate: 1.18 + Math.random() * 0.18,
          delaySec: 0.66,
          pan: 0.42,
          maxDurationSec: 0.26,
        });
      }
      return;
    }

    if (profile === 'smg_9mm') {
      this.playBuffer('pistol_9mm_shot', {
        gain: 0.96 * attenuation,
        playbackRate: 0.88 + Math.random() * 0.07,
        pan: stereoPan,
      });
      if (distance <= 1) {
        this.playBuffer('casing_clink', {
          gain: 0.12,
          playbackRate: 1.58 + Math.random() * 0.28,
          delaySec: 0.23 + Math.random() * 0.07,
          pan: 0.36,
          maxDurationSec: 0.22,
        });
      }
      return;
    }

    if (profile === 'lmg_792') {
      this.playBuffer('ak47_shot', {
        gain: 0.94 * attenuation,
        playbackRate: 1.12 + Math.random() * 0.07,
        pan: stereoPan,
      });
      if (distance <= 1) {
        this.playBuffer('ak47_click', {
          gain: 0.2,
          playbackRate: 1.65 + Math.random() * 0.15,
          maxDurationSec: 0.08,
        });
        this.playBuffer('casing_clink', {
          gain: 0.14,
          playbackRate: 1.38 + Math.random() * 0.24,
          delaySec: 0.2,
          pan: 0.4,
          maxDurationSec: 0.22,
        });
      }
      return;
    }

    const isRifle = profile === 'rifle_762';
    const key: SoundEffectKey = isRifle ? 'ak47_shot' : 'pistol_9mm_shot';
    const rateJitter = (isRifle ? 0.96 : 0.98) + Math.random() * 0.08;

    this.playBuffer(key, {
      gain: (isRifle ? 0.92 : 1.05) * attenuation,
      playbackRate: rateJitter,
      pan: stereoPan,
    });

    if (distance <= 1) {
      this.playBuffer('casing_clink', {
        gain: isRifle ? 0.14 : 0.12,
        playbackRate: (isRifle ? 1.45 : 1.65) + Math.random() * 0.35,
        delaySec: 0.26 + Math.random() * 0.08,
        pan: 0.38,
        maxDurationSec: 0.24,
      });
    }
  }

  /**
   * Sonido real de recarga sincronizado por arma/perfil.
   */
  public playReloadSequence(weaponId: string, soundProfile?: string) {
    if (soundProfile === 'pistol_9mm' || weaponId === 'glock18') {
      this.playBuffer('pistol_reload', { gain: 0.88, playbackRate: 1.02 });
      this.playBuffer('ak47_click', {
        gain: 0.42,
        playbackRate: 1.45,
        delaySec: 0.85,
        maxDurationSec: 0.22,
      });
      return;
    }
    if (soundProfile === 'sniper_338' || weaponId === 'awm') {
      this.playBuffer('ak47_reload', { gain: 0.78, playbackRate: 0.82 });
      this.playBuffer('ak47_click', {
        gain: 0.45,
        playbackRate: 0.88,
        delaySec: 1.65,
        maxDurationSec: 0.24,
      });
      return;
    }
    if (soundProfile === 'smg_9mm' || weaponId === 'mp40') {
      this.playBuffer('pistol_reload', { gain: 0.82, playbackRate: 0.9 });
      this.playBuffer('ak47_click', {
        gain: 0.44,
        playbackRate: 1.24,
        delaySec: 1.35,
        maxDurationSec: 0.22,
      });
      return;
    }
    if (soundProfile === 'lmg_792' || weaponId === 'mg42') {
      this.playBuffer('ak47_reload', { gain: 0.84, playbackRate: 0.86 });
      this.playBuffer('ak47_click', {
        gain: 0.46,
        playbackRate: 0.95,
        delaySec: 1.95,
        maxDurationSec: 0.25,
      });
      return;
    }
    this.playBuffer('ak47_reload', { gain: 0.72, playbackRate: 0.98 });
  }

  /**
   * Clic mecánico real de enfunde, desenfunde o cambio de arma.
   */
  public playWeaponSwitch(
    weaponId = 'ak47',
    phase: 'draw' | 'holster' = 'draw',
    soundProfile?: string
  ) {
    const isLight = soundProfile === 'pistol_9mm' || soundProfile === 'smg_9mm' || weaponId === 'glock18' || weaponId === 'mp40';
    const isHeavy = soundProfile === 'sniper_338' || soundProfile === 'lmg_792' || weaponId === 'awm' || weaponId === 'mg42';
    const baseRate = isLight ? 1.45 : isHeavy ? 0.84 : 1.12;
    this.playBuffer('ak47_click', {
      gain: phase === 'holster' ? 0.28 : 0.4,
      playbackRate: phase === 'holster' ? baseRate * 0.82 : baseRate,
      maxDurationSec: 0.25,
    });
  }

  public playHitmarker(headshot: boolean) {
    if (headshot) {
      this.playBuffer('headshot_ping', {
        gain: 0.55,
        playbackRate: 1.55,
        maxDurationSec: 0.22,
      });
    } else {
      this.playBuffer('hit_body', {
        gain: 0.42,
        playbackRate: 1.25 + Math.random() * 0.12,
        maxDurationSec: 0.18,
      });
    }
  }

  public playPlayerHurt() {
    this.playBuffer('player_hurt', {
      gain: 0.62,
      playbackRate: 0.9 + Math.random() * 0.1,
      maxDurationSec: 0.28,
    });
  }

  public playFootstep() {
    this.stepParity = !this.stepParity;
    this.playBuffer(this.stepParity ? 'footstep_01' : 'footstep_02', {
      gain: 0.18,
      playbackRate: 1.18 + Math.random() * 0.16,
      maxDurationSec: 0.16,
    });
  }

  public playUiClick(accent = false) {
    this.playBuffer('ui_click', {
      gain: accent ? 0.34 : 0.24,
      playbackRate: accent ? 1.18 : 0.95,
      maxDurationSec: 0.15,
    });
  }
}

export const soundEngine = new TacticalSoundEngine();
