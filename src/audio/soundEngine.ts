/**
 * Motor de audio procedural Web Audio API (cero archivos externos).
 * Sintetiza disparos diferenciados de AK-47 (7.62mm grave con eco urbano) y
 * Glock 18 (9mm seco y rápido), tintineo metálico de casquillos de latón al caer
 * al asfalto, fases mecánicas de recarga, impactos, headshots, pasos y sonidos de UI.
 */

class TacticalSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private volume = 0.75;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.buildNoiseBuffer(this.ctx, 1.5);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private buildNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public unlock() {
    this.ensureContext();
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

  /**
   * Disparo del jugador o de un bot (con atenuación 3D por distancia).
   */
  public playGunshot(profile: 'rifle_762' | 'pistol_9mm', distance = 0) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    const attenuation = distance <= 1 ? 1.0 : Math.max(0.04, 1 / (1 + distance * 0.14));
    if (attenuation <= 0.05) return;

    const now = ctx.currentTime;
    const pitchJitter = 0.94 + Math.random() * 0.12;
    const isRifle = profile === 'rifle_762';

    // 1. Golpe balístico sub-grave (pecho)
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = isRifle ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime((isRifle ? 165 : 230) * pitchJitter, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + (isRifle ? 0.11 : 0.07));
    oscGain.gain.setValueAtTime((isRifle ? 0.55 : 0.36) * attenuation, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + (isRifle ? 0.14 : 0.085));
    osc.connect(oscGain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);

    // 2. Estallido de pólvora filtrado + cola urbana
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime((isRifle ? 1350 : 1950) * pitchJitter, now);
    filter.frequency.exponentialRampToValueAtTime(isRifle ? 260 : 420, now + (isRifle ? 0.24 : 0.13));
    filter.Q.value = isRifle ? 0.75 : 0.95;

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime((isRifle ? 0.85 : 0.58) * attenuation, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + (isRifle ? 0.28 : 0.15));

    noise.connect(filter).connect(noiseGain).connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.3);

    // 3. Chasquido metálico del cerrojo/corredera y tintineo de casquillo (solo jugador cercano)
    if (distance <= 1) {
      this.playMechanicalClick(now + 0.025, isRifle ? 2600 : 3400, 0.09);
      this.playCasingClink(now + 0.31 + Math.random() * 0.07);
    }
  }

  private playMechanicalClick(when: number, freq: number, gainAmp: number) {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, when);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.45, when + 0.025);
    g.gain.setValueAtTime(gainAmp, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.03);
    osc.connect(g).connect(this.masterGain);
    osc.start(when);
    osc.stop(when + 0.035);
  }

  private playCasingClink(when: number) {
    if (!this.ctx || !this.masterGain) return;
    const baseFreq = 4200 + Math.random() * 900;
    for (let bounce = 0; bounce < 2; bounce++) {
      const t = when + bounce * 0.095;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * (1 + bounce * 0.08), t);
      g.gain.setValueAtTime(0.055 / (bounce + 1), t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.065);
      osc.connect(g).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.07);
    }
  }

  /**
   * Secuencia de audio mecánica sincronizada con la animación de recarga de Blender.
   */
  public playReloadSequence(weaponId: 'ak47' | 'glock18') {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (weaponId === 'ak47') {
      // Liberación de cargador -> extracción -> golpe de inserción -> cerrojo atrás y adelante
      this.playMechanicalClick(now + 0.28, 1400, 0.14);
      this.playMechanicalClick(now + 0.52, 950, 0.12);
      this.playMechanicalClick(now + 1.25, 1650, 0.18);
      this.playMechanicalClick(now + 1.68, 2300, 0.16);
      this.playMechanicalClick(now + 1.84, 2900, 0.20);
    } else {
      // Botón cargador -> caída -> encaje -> corredera
      this.playMechanicalClick(now + 0.18, 1900, 0.12);
      this.playMechanicalClick(now + 0.98, 2100, 0.17);
      this.playMechanicalClick(now + 1.26, 3100, 0.18);
      this.playMechanicalClick(now + 1.38, 3600, 0.16);
    }
  }

  public playHitmarker(headshot: boolean) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = headshot ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(headshot ? 1950 : 1100, now);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 2600 : 720, now + 0.055);
    g.gain.setValueAtTime(headshot ? 0.22 : 0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playPlayerHurt() {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playFootstep() {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340 + Math.random() * 120;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    src.connect(filter).connect(g).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.09);
  }

  public playUiClick(accent = false) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    this.playMechanicalClick(now, accent ? 1600 : 1100, 0.08);
  }
}

export const soundEngine = new TacticalSoundEngine();
