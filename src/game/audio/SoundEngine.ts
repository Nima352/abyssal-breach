/**
 * 100% Procedural Web Audio API Submarine Soundscape
 * Includes a dynamic BiquadFilterNode low-pass underwater muffling bus (~450Hz when submerged).
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private underwaterFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private submerged = false;
  private loopCooldowns = new Map<string, number>();

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.underwaterFilter = this.ctx.createBiquadFilter();
      this.underwaterFilter.type = 'lowpass';
      this.underwaterFilter.frequency.value = 18000;
      this.underwaterFilter.Q.value = 1.2;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;

      this.underwaterFilter.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Pre-generate 1.5s white noise buffer for water spray, extinguisher hiss, welding crackle
      const sr = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, Math.floor(sr * 1.5), sr);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    } catch {
      this.ctx = null;
    }
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.underwaterFilter = null;
    this.noiseBuffer = null;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.04);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /**
   * Smoothly engage ~450Hz underwater muffling when the local player's head is submerged.
   */
  public setUnderwater(isSubmerged: boolean): void {
    if (this.submerged === isSubmerged) return;
    this.submerged = isSubmerged;
    if (this.underwaterFilter && this.ctx) {
      const targetFreq = isSubmerged ? 450 : 18000;
      this.underwaterFilter.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.09);
    }
  }

  private canPlay(key: string, minIntervalMs: number): boolean {
    const now = performance.now();
    const prev = this.loopCooldowns.get(key) ?? 0;
    if (now - prev < minIntervalMs) return false;
    this.loopCooldowns.set(key, now);
    return true;
  }

  private ready(): boolean {
    if (this.muted) return false;
    if (!this.ctx || !this.underwaterFilter) return false;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  /** Resonant Submarine Sonar PING with echoing tail */
  public playSonarPing(): void {
    if (!this.ready() || !this.ctx || !this.underwaterFilter) return;
    const t = this.ctx.currentTime;
    const freqs = [1320, 2640];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.underwaterFilter) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.992, t + 1.4);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(idx === 0 ? 0.34 : 0.08, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 1.5);
      osc.connect(gain);
      gain.connect(this.underwaterFilter);
      osc.start(t);
      osc.stop(t + 1.55);
    });
  }

  /** Heavy Hydraulic Bulkhead Door Slam (ka-chunk!) */
  public playDoorSlam(open: boolean): void {
    if (!this.ready() || !this.ctx || !this.underwaterFilter) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(open ? 140 : 190, t);
    osc.frequency.exponentialRampToValueAtTime(open ? 80 : 48, t + 0.14);
    gain.gain.setValueAtTime(0.32, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(gain);
    gain.connect(this.underwaterFilter);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  /** Emergency Dive Klaxon (*AOOOGA!*) */
  public playKlaxon(): void {
    if (!this.ready() || !this.ctx || !this.underwaterFilter || !this.canPlay('klaxon', 2200)) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340, t);
    osc.frequency.linearRampToValueAtTime(520, t + 0.16);
    osc.frequency.linearRampToValueAtTime(490, t + 0.38);
    osc.frequency.linearRampToValueAtTime(280, t + 0.56);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.18, t + 0.04);
    gain.gain.setValueAtTime(0.16, t + 0.42);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
    osc.connect(gain);
    gain.connect(this.underwaterFilter);
    osc.start(t);
    osc.stop(t + 0.65);
  }

  /** Blackout Power-Down Whine */
  public playBlackout(): void {
    if (!this.ready() || !this.ctx || !this.underwaterFilter || !this.canPlay('blackout', 2000)) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(280, t);
    osc.frequency.exponentialRampToValueAtTime(32, t + 0.95);
    gain.gain.setValueAtTime(0.24, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 1.0);
    osc.connect(gain);
    gain.connect(this.underwaterFilter);
    osc.start(t);
    osc.stop(t + 1.05);
  }

  /** Deep Metallic Hull Impact / Groan */
  public playHullImpact(heavy = false): void {
    if (!this.ready() || !this.ctx || !this.underwaterFilter) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    const startF = heavy ? 85 : 130;
    osc.frequency.setValueAtTime(startF * (0.92 + Math.random() * 0.16), t);
    osc.frequency.exponentialRampToValueAtTime(26, t + (heavy ? 0.55 : 0.28));
    gain.gain.setValueAtTime(heavy ? 0.42 : 0.28, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.6 : 0.32));
    osc.connect(gain);
    gain.connect(this.underwaterFilter);
    osc.start(t);
    osc.stop(t + (heavy ? 0.65 : 0.35));
  }

  /** Plasma Welder Electric Crackle (throttled pulse) */
  public playWelderPulse(): void {
    if (!this.ready() || !this.ctx || !this.underwaterFilter || !this.noiseBuffer || !this.canPlay('weld', 75)) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2400 + Math.random() * 1400;
    filter.Q.value = 3.5;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.underwaterFilter);
    src.start(t, Math.random() * 0.8, 0.09);
  }

  /** CO2 Fire Extinguisher Hiss */
  public playExtinguisherPulse(): void {
    if (!this.ready() || !this.ctx || !this.underwaterFilter || !this.noiseBuffer || !this.canPlay('ext', 90)) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1800;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.underwaterFilter);
    src.start(t, Math.random() * 0.8, 0.12);
  }

  /** Pressurized Breach Water Spray Loop Pulse */
  public playBreachSpray(): void {
    if (!this.ready() || !this.ctx || !this.underwaterFilter || !this.noiseBuffer || !this.canPlay('spray', 220)) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 950;
    filter.Q.value = 1.4;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.06, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.underwaterFilter);
    src.start(t, Math.random() * 0.6, 0.25);
  }

  /** Wrench Metallic Clank */
  public playWrenchClank(): void {
    if (!this.ready() || !this.ctx || !this.underwaterFilter || !this.canPlay('wrench', 190)) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(620 * (0.9 + Math.random() * 0.2), t);
    osc.frequency.exponentialRampToValueAtTime(340, t + 0.06);
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    osc.connect(gain);
    gain.connect(this.underwaterFilter);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  /** Exterior Autocannon / Harpoon Turret Thump */
  public playTurretShot(): void {
    if (!this.ready() || !this.ctx || !this.underwaterFilter) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(260 * (0.94 + Math.random() * 0.12), t);
    osc.frequency.exponentialRampToValueAtTime(55, t + 0.12);
    gain.gain.setValueAtTime(0.24, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    osc.connect(gain);
    gain.connect(this.underwaterFilter);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  /** Stun Baton Electric Zap */
  public playStunZap(): void {
    if (!this.ready() || !this.ctx || !this.underwaterFilter) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(980, t);
    osc.frequency.setValueAtTime(420, t + 0.04);
    osc.frequency.setValueAtTime(1120, t + 0.08);
    gain.gain.setValueAtTime(0.22, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(gain);
    gain.connect(this.underwaterFilter);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  /** Intercom Emote / Vote Chirp */
  public playEmoteChirp(): void {
    if (!this.ready() || !this.ctx || !this.underwaterFilter) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.setValueAtTime(1174, t + 0.05);
    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(gain);
    gain.connect(this.underwaterFilter);
    osc.start(t);
    osc.stop(t + 0.13);
  }

  /** Coffee Slurp + Speed Ding */
  public playCoffeeSlurp(): void {
    if (!this.ready() || !this.ctx || !this.underwaterFilter) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, t);
    osc.frequency.exponentialRampToValueAtTime(780, t + 0.16);
    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(gain);
    gain.connect(this.underwaterFilter);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  /** Distant Abyssal Leviathan Sub-Bass Roar */
  public playLeviathanRoar(): void {
    if (!this.ready() || !this.ctx || !this.underwaterFilter || !this.canPlay('roar', 3500)) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc2.type = 'sine';
    osc.frequency.setValueAtTime(64, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 1.4);
    osc2.frequency.setValueAtTime(48, t);
    osc2.frequency.exponentialRampToValueAtTime(24, t + 1.4);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.36, t + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 1.55);
    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(this.underwaterFilter);
    osc.start(t);
    osc2.start(t);
    osc.stop(t + 1.6);
    osc2.stop(t + 1.6);
  }

  /** Deep Metallic Pressure Hull Creak & Groan (below 2,400m depth) */
  public playHullCreak(): void {
    if (!this.ready() || !this.ctx || !this.underwaterFilter || !this.canPlay('creak', 5500)) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(76 + Math.random() * 18, t);
    osc.frequency.linearRampToValueAtTime(52, t + 1.25);

    lfo.frequency.value = 11 + Math.random() * 6;
    lfoGain.gain.value = 9;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    filter.type = 'bandpass';
    filter.frequency.value = 240;
    filter.Q.value = 4.5;

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.18, t + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 1.3);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.underwaterFilter);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + 1.35);
    lfo.stop(t + 1.35);
  }

  /** Gushing Bulkhead Door Waterfall Surge Roar */
  public playWaterSurge(): void {
    if (!this.ready() || !this.ctx || !this.underwaterFilter || !this.noiseBuffer || !this.canPlay('surge', 900)) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(620, t);
    filter.frequency.exponentialRampToValueAtTime(280, t + 1.1);
    filter.Q.value = 1.1;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.28, t + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.underwaterFilter);
    src.start(t, 0, 1.25);
  }
}
