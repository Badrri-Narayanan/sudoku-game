/*
 * Sound effects synthesized with the Web Audio API, so there are no audio
 * files to load. Each digit has its own pitch on a pentatonic scale, which
 * makes a run of correct entries sound like a melody.
 */
(function (root) {
  'use strict';

  const PENTATONIC = [0, 2, 4, 7, 9, 12, 14, 16, 19]; // semitones above the root
  const ROOT_HZ = 392; // G4

  class Sfx {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.enabled = true;
    }

    /** Browsers only allow audio after a user gesture, so create lazily. */
    ensure() {
      if (!this.enabled) return null;
      const AudioCtx = root.AudioContext || root.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.35;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    }

    tone({ freq, type = 'sine', start = 0, duration = 0.15, volume = 0.5, slideTo = null, attack = 0.005 }) {
      const ctx = this.ensure();
      if (!ctx) return;
      const t0 = ctx.currentTime + start;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(volume, t0 + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t0);
      osc.stop(t0 + duration + 0.02);
    }

    digitFreq(digit) {
      return ROOT_HZ * Math.pow(2, PENTATONIC[digit - 1] / 12);
    }

    select() {
      this.tone({ freq: 1200, type: 'sine', duration: 0.04, volume: 0.08 });
    }

    place(digit) {
      const f = this.digitFreq(digit);
      this.tone({ freq: f, type: 'triangle', duration: 0.25, volume: 0.45 });
      this.tone({ freq: f * 2, type: 'sine', duration: 0.12, volume: 0.12 });
    }

    note(on) {
      this.tone({ freq: on ? 1500 : 1100, type: 'sine', duration: 0.05, volume: 0.1 });
    }

    erase() {
      this.tone({ freq: 500, type: 'sine', duration: 0.12, volume: 0.2, slideTo: 250 });
    }

    mistake() {
      this.tone({ freq: 160, type: 'square', duration: 0.22, volume: 0.18, slideTo: 110 });
      this.tone({ freq: 166, type: 'sawtooth', duration: 0.22, volume: 0.08, slideTo: 115 });
    }

    blocked() {
      this.tone({ freq: 220, type: 'sine', duration: 0.06, volume: 0.1 });
    }

    undo() {
      this.tone({ freq: 700, type: 'sine', duration: 0.1, volume: 0.15, slideTo: 450 });
    }

    hint() {
      [0, 4, 7, 12].forEach((semi, k) => {
        this.tone({ freq: 784 * Math.pow(2, semi / 12), start: k * 0.05, duration: 0.3, volume: 0.15 });
      });
    }

    unit(count = 1) {
      const steps = [0, 4, 7, 12, 16, 19].slice(0, 3 + count);
      steps.forEach((semi, k) => {
        this.tone({ freq: 523 * Math.pow(2, semi / 12), type: 'triangle', start: 0.12 + k * 0.07, duration: 0.25, volume: 0.25 });
      });
    }

    win() {
      const melody = [0, 4, 7, 12, 7, 12, 16, 19, 24];
      melody.forEach((semi, k) => {
        this.tone({ freq: 523 * Math.pow(2, semi / 12), type: 'triangle', start: k * 0.11, duration: 0.35, volume: 0.3 });
      });
      [0, 4, 7].forEach((semi) => {
        this.tone({ freq: 262 * Math.pow(2, semi / 12), start: melody.length * 0.11, duration: 1.2, volume: 0.18 });
      });
    }

    lose() {
      [7, 6, 5, 0].forEach((semi, k) => {
        this.tone({ freq: 220 * Math.pow(2, semi / 12), type: 'triangle', start: k * 0.22, duration: 0.4, volume: 0.25 });
      });
    }

    unlock() {
      [12, 19, 24].forEach((semi, k) => {
        this.tone({ freq: 523 * Math.pow(2, semi / 12), start: k * 0.08, duration: 0.4, volume: 0.15 });
      });
    }
  }

  root.SudokuSfx = new Sfx();
})(typeof window !== 'undefined' ? window : globalThis);
