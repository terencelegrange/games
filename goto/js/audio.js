/**
 * GOTO — Procedural Web Audio API Sound Effects
 * 100% synthesized tactile audio (zero external audio files).
 */
class GotoAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(val) {
    this.muted = Boolean(val);
  }

  playTone(freq, duration, type = 'sine', volume = 0.08, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  tap() {
    this.playTone(520, 0.045, 'triangle', 0.05);
  }

  delete() {
    this.playTone(300, 0.05, 'triangle', 0.04);
  }

  step(matchCount = 0) {
    const base = 440 + matchCount * 55;
    this.playTone(base, 0.11, 'sine', 0.08, 0);
    this.playTone(base * 1.25, 0.13, 'sine', 0.07, 0.06);
  }

  invalid() {
    this.playTone(170, 0.12, 'sawtooth', 0.06, 0);
    this.playTone(140, 0.15, 'sawtooth', 0.06, 0.09);
  }

  undo() {
    this.playTone(390, 0.08, 'sine', 0.05, 0);
    this.playTone(310, 0.09, 'sine', 0.05, 0.05);
  }

  hint() {
    this.playTone(660, 0.09, 'sine', 0.06, 0);
    this.playTone(880, 0.14, 'sine', 0.06, 0.07);
  }

  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.22, 'triangle', 0.09, idx * 0.085);
    });
  }
}

export const sound = new GotoAudio();
