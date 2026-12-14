// Procedural Web Audio API Sound Engine for Realistic Diesel Truck & Environment Audio

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.initialized = false;
    this.volume = 0.75;
    this.muted = false;

    // Continuous nodes
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineSub = null;
    this.engineFilter = null;
    this.engineGain = null;

    this.turboOsc = null;
    this.turboGain = null;

    this.tireNoiseGain = null;
    this.tireFilter = null;

    this.rainGain = null;
    this.windGain = null;

    this.hornOsc1 = null;
    this.hornOsc2 = null;
    this.hornGain = null;
    this.hornActive = false;

    this.reverseBeepTimer = 0;
    this.wasMoving = false;
    this.engineRunning = true;
  }

  init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;
    this.masterGain.connect(this.ctx.destination);

    this._setupEngineNodes();
    this._setupAmbienceNodes();
    this._setupHornNodes();

    this.initialized = true;
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, val));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
    }
  }

  _createNoiseBuffer(seconds = 2) {
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * seconds;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Pink-ish noise
      data[i] = (lastOut + 0.04 * white) / 1.04;
      lastOut = data[i];
      data[i] *= 2.5;
    }
    return buffer;
  }

  _setupEngineNodes() {
    const ctx = this.ctx;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 180;
    this.engineFilter.Q.value = 2.8;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.0;

    // Primary diesel combustion pulse (sawtooth)
    this.engineOsc1 = ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 34;

    // Harmonic cylinder rumble
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'triangle';
    this.engineOsc2.frequency.value = 68;

    // Deep sub-bass thump
    this.engineSub = ctx.createOscillator();
    this.engineSub.type = 'sine';
    this.engineSub.frequency.value = 22;

    const subGain = ctx.createGain();
    subGain.gain.value = 0.65;

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineSub.connect(subGain);
    subGain.connect(this.engineFilter);

    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    this.engineOsc1.start();
    this.engineOsc2.start();
    this.engineSub.start();

    // Turbocharger whistle
    this.turboOsc = ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboOsc.frequency.value = 1200;
    this.turboGain = ctx.createGain();
    this.turboGain.gain.value = 0.0;
    this.turboOsc.connect(this.turboGain);
    this.turboGain.connect(this.masterGain);
    this.turboOsc.start();
  }

  _setupAmbienceNodes() {
    const ctx = this.ctx;
    const noiseBuf = this._createNoiseBuffer(3);

    // Tire / road surface noise
    const tireSrc = ctx.createBufferSource();
    tireSrc.buffer = noiseBuf;
    tireSrc.loop = true;
    this.tireFilter = ctx.createBiquadFilter();
    this.tireFilter.type = 'bandpass';
    this.tireFilter.frequency.value = 320;
    this.tireFilter.Q.value = 0.9;
    this.tireNoiseGain = ctx.createGain();
    this.tireNoiseGain.gain.value = 0;
    tireSrc.connect(this.tireFilter);
    this.tireFilter.connect(this.tireNoiseGain);
    this.tireNoiseGain.connect(this.masterGain);
    tireSrc.start();

    // Rain noise
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = noiseBuf;
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 900;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    rainSrc.start();

    // Wind ambience
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 420;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.masterGain);
    windSrc.start();
  }

  _setupHornNodes() {
    const ctx = this.ctx;
    this.hornGain = ctx.createGain();
    this.hornGain.gain.value = 0;

    const hornFilter = ctx.createBiquadFilter();
    hornFilter.type = 'lowpass';
    hornFilter.frequency.value = 1100;

    this.hornOsc1 = ctx.createOscillator();
    this.hornOsc1.type = 'sawtooth';
    this.hornOsc1.frequency.value = 185; // F#3

    this.hornOsc2 = ctx.createOscillator();
    this.hornOsc2.type = 'sawtooth';
    this.hornOsc2.frequency.value = 233; // A#3 (classic dual-tone air horn!)

    this.hornOsc1.connect(hornFilter);
    this.hornOsc2.connect(hornFilter);
    hornFilter.connect(this.hornGain);
    this.hornGain.connect(this.masterGain);

    this.hornOsc1.start();
    this.hornOsc2.start();
  }

  update(dt, { rpmNorm, throttle, speedKmh, gear, surface, weather, engineOn, isInterior, reversing }) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    const cabDamp = isInterior ? 0.52 : 1.0;

    if (engineOn) {
      const baseFreq = 26 + rpmNorm * 62;
      this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.04);
      this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.04);
      this.engineSub.frequency.setTargetAtTime(baseFreq * 0.55, now, 0.04);

      const cutoff = (120 + rpmNorm * 420 + throttle * 260) * (isInterior ? 0.65 : 1.0);
      this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.05);

      const eGain = (0.14 + throttle * 0.14 + rpmNorm * 0.08) * cabDamp;
      this.engineGain.gain.setTargetAtTime(eGain, now, 0.06);

      // Turbo spool
      const turboFreq = 1100 + rpmNorm * 2400;
      const tGain = Math.max(0, (rpmNorm - 0.35) * throttle * 0.045) * cabDamp;
      this.turboOsc.frequency.setTargetAtTime(turboFreq, now, 0.08);
      this.turboGain.gain.setTargetAtTime(tGain, now, 0.08);
    } else {
      this.engineGain.gain.setTargetAtTime(0, now, 0.1);
      this.turboGain.gain.setTargetAtTime(0, now, 0.1);
    }

    // Tire roll sound
    const absSpd = Math.abs(speedKmh);
    const tireLevel = Math.min(1, absSpd / 90) * (surface === 'mud' || surface === 'gravel' ? 0.22 : 0.11) * cabDamp;
    const tireFreq = surface === 'gravel' ? 680 : surface === 'mud' ? 210 : surface === 'wet' ? 950 : 380;
    this.tireFilter.frequency.setTargetAtTime(tireFreq, now, 0.1);
    this.tireNoiseGain.gain.setTargetAtTime(tireLevel, now, 0.08);

    // Rain & wind
    const rainTarget = weather === 'storm' ? 0.22 : weather === 'rain' ? 0.12 : 0;
    this.rainGain.gain.setTargetAtTime(rainTarget * (isInterior ? 0.45 : 1.0), now, 0.3);
    const windTarget = (0.015 + Math.min(0.12, (absSpd / 120) * 0.1)) * (isInterior ? 0.35 : 1.0);
    this.windGain.gain.setTargetAtTime(windTarget, now, 0.2);

    // Reverse alarm beep
    if (reversing && engineOn && absSpd > 0.6) {
      this.reverseBeepTimer -= dt;
      if (this.reverseBeepTimer <= 0) {
        this.reverseBeepTimer = 0.72;
        this._playTone(1180, 0.18, 'square', 0.08 * cabDamp);
      }
    } else {
      this.reverseBeepTimer = 0.05;
    }

    // Air brake release when coming to a halt
    if (this.wasMoving && absSpd < 0.8 && engineOn) {
      this.playAirBrake();
    }
    this.wasMoving = absSpd > 5;
  }

  setHorn(active) {
    this.init();
    if (!this.initialized || !this.ctx) return;
    if (active === this.hornActive) return;
    this.hornActive = active;
    const now = this.ctx.currentTime;
    this.hornGain.gain.setTargetAtTime(active ? 0.22 : 0, now, 0.03);
  }

  playAirBrake() {
    if (!this.initialized || !this.ctx) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this._createNoiseBuffer(0.4);
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 2600;
    filt.Q.value = 1.4;
    const g = ctx.createGain();
    const now = ctx.currentTime;
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.35);
  }

  playIndicatorClick(on) {
    if (!this.initialized || !this.ctx) return;
    this._playTone(on ? 920 : 740, 0.035, 'triangle', 0.05);
  }

  playHitchClunk() {
    if (!this.initialized || !this.ctx) return;
    this._playTone(95, 0.16, 'sawtooth', 0.22);
    setTimeout(() => this._playTone(145, 0.12, 'triangle', 0.16), 90);
  }

  playThunder() {
    if (!this.initialized || !this.ctx) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this._createNoiseBuffer(2.5);
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 180;
    const g = ctx.createGain();
    const now = ctx.currentTime;
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.45, now + 0.15);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.4);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 2.5);
  }

  playCrash(intensity = 0.5) {
    if (!this.initialized || !this.ctx) return;
    this._playTone(68, 0.24, 'sawtooth', Math.min(0.32, 0.12 + intensity * 0.22));
  }

  playSuccess() {
    if (!this.initialized || !this.ctx) return;
    this._playTone(523.25, 0.12, 'sine', 0.14);
    setTimeout(() => this._playTone(659.25, 0.12, 'sine', 0.14), 100);
    setTimeout(() => this._playTone(783.99, 0.24, 'sine', 0.16), 200);
  }

  _playTone(freq, duration, type = 'sine', gainVal = 0.1) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const now = ctx.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }
}
