// Procedural Web Audio synthesizer — zero external audio files required.

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastStepAt = 0;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  _tone(freq, dur, type = 'sine', vol = 0.12, slideTo = null, delay = 0) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, slideTo), now + dur);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  step() {
    if (this.muted || !this.ctx) return;
    const now = performance.now();
    if (now - this.lastStepAt < 175) return;
    this.lastStepAt = now;
    this._tone(110 + Math.random() * 26, 0.04, 'triangle', 0.03, 60);
  }

  dash() {
    this._tone(240, 0.14, 'sawtooth', 0.06, 620);
    this._tone(520, 0.16, 'triangle', 0.05, 190, 0.03);
  }

  rewind() {
    this._tone(180, 0.22, 'sine', 0.09, 540);
    this._tone(270, 0.24, 'triangle', 0.07, 720, 0.04);
    this._tone(420, 0.22, 'sine', 0.05, 960, 0.08);
  }

  plateOn() {
    this._tone(360, 0.09, 'square', 0.05, 520);
    this._tone(640, 0.12, 'sine', 0.07, 680, 0.03);
  }

  plateOff() {
    this._tone(420, 0.09, 'triangle', 0.045, 250);
  }

  doorOpen() {
    this._tone(160, 0.18, 'sawtooth', 0.05, 260);
    this._tone(480, 0.16, 'sine', 0.06, 620, 0.04);
  }

  pickupCore() {
    this._tone(523.25, 0.14, 'sine', 0.11);
    this._tone(659.25, 0.15, 'sine', 0.1, 665, 0.07);
    this._tone(783.99, 0.18, 'triangle', 0.1, 790, 0.14);
    this._tone(1046.5, 0.28, 'sine', 0.09, 1055, 0.21);
  }

  pickupChip() {
    this._tone(660, 0.11, 'triangle', 0.09);
    this._tone(990, 0.16, 'sine', 0.08, 1010, 0.06);
  }

  laserBlock() {
    this._tone(280, 0.05, 'sawtooth', 0.025, 220);
  }

  caught() {
    this._tone(320, 0.22, 'sawtooth', 0.1, 95);
    this._tone(190, 0.28, 'square', 0.07, 70, 0.06);
  }

  victory() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, idx) => {
      this._tone(f, 0.34, 'triangle', 0.09, f * 1.01, idx * 0.075);
    });
  }

  click() {
    this._tone(460, 0.05, 'sine', 0.05, 580);
  }

  tickLow() {
    this._tone(880, 0.045, 'sine', 0.045, 720);
  }
}

export const sound = new SoundEngine();
