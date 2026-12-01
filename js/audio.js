// Sunete scurte generate direct în browser (fără fișiere, merg și offline).
// Cât timp ține ochii închiși el nu vede ecranul, așa că sunetul îi spune când a fost „prins”.

import { logError } from './log.js';

// f = frecvența (Hz), d = durata (s), g = volum relativ
const NOTES = {
  caught: [{ f: 880, d: 0.09 }, { f: 1320, d: 0.14 }], // clipitul ținut a fost prins: poate deschide ochii
  chained: [{ f: 620, d: 0.08 }], // ținut prea repede după o selecție: nu se selectează
  pause: [{ f: 660, d: 0.16 }, { f: 440, d: 0.3 }],
  resume: [{ f: 440, d: 0.16 }, { f: 660, d: 0.3 }],
  back: [{ f: 523, d: 0.09 }, { f: 392, d: 0.16 }],
  triple: [{ f: 988, d: 0.14 }, { f: 784, d: 0.14 }, { f: 988, d: 0.14 }, { f: 784, d: 0.2 }],
  cueClose: [{ f: 1000, d: 0.28, type: 'triangle' }],
  cueOpen: [{ f: 520, d: 0.28, type: 'triangle' }],
  cueUp: [{ f: 760, d: 0.12, type: 'triangle' }, { f: 1140, d: 0.2, type: 'triangle' }],
  done: [{ f: 660, d: 0.12 }, { f: 880, d: 0.12 }, { f: 1320, d: 0.25 }],
  error: [{ f: 300, d: 0.3, type: 'square', g: 0.35 }],
  test: [{ f: 660, d: 0.15 }, { f: 990, d: 0.2 }],
};

export class Sound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.volume = 0.9;
  }

  // Trebuie apelată dintr-o apăsare (regulă a browserelor, mai ales pe iPhone).
  unlock() {
    try {
      // iPhone: fără asta, butonul de silențios poate opri sunetele paginii.
      if (navigator.audioSession && navigator.audioSession.type !== 'playback') {
        try {
          navigator.audioSession.type = 'playback';
        } catch {
          // nesuportat
        }
      }
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.volume;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
      // Un sunet gol — deblochează redarea pe iPhone.
      const b = this.ctx.createBuffer(1, 1, 22050);
      const s = this.ctx.createBufferSource();
      s.buffer = b;
      s.connect(this.ctx.destination);
      s.start(0);
      return true;
    } catch (e) {
      logError('sound.unlock', e);
      return false;
    }
  }

  get running() {
    return !!this.ctx && this.ctx.state === 'running';
  }

  get state() {
    return this.ctx ? this.ctx.state : 'nepornit';
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Number(v) || 0));
    if (this.master) this.master.gain.value = this.volume;
  }

  play(name) {
    const seq = NOTES[name];
    if (!seq || !this.ctx) return;
    try {
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
      let t = this.ctx.currentTime + 0.02;
      for (const n of seq) {
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = n.type || 'sine';
        o.frequency.setValueAtTime(n.f, t);
        const peak = 0.55 * (n.g ?? 1);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(peak, t + 0.008);
        g.gain.setValueAtTime(peak, t + Math.max(0.01, n.d * 0.6));
        g.gain.linearRampToValueAtTime(0.0001, t + n.d);
        o.connect(g);
        g.connect(this.master);
        o.start(t);
        o.stop(t + n.d + 0.03);
        t += n.d + 0.03;
      }
    } catch (e) {
      logError('sound.play', e);
    }
  }
}
