// Mașina de stări care transformă semnalul „ochi închiși” (0 = deschiși, 1 = închiși, raportat
// la calibrarea lui) în gesturi. Durata închiderii decide ce înseamnă:
//   sub intentMs            → clipit natural, ignorat
//   intentMs … pauseMs      → selecție
//   pauseMs … restMs        → pauză / reluare
//   peste restMs            → odihnă (pune pauză, dar nu scoate din pauză)
// Plus: privit în sus ținut → Înapoi; 3 clipiri ținute, rapide → CHEAMĂ.
// Fără DOM — se testează în Node.

import { GESTURE_DEFAULTS } from '../config.js';

export const GESTURE_BASE = Object.freeze({
  ...GESTURE_DEFAULTS,
  closeThr: 0.6,
  openThr: 0.4,
  upEnabled: false,
  upThr: 0.6,
  upDownThr: 0.4,
  tripleEnabled: true,
});

export class GestureRecognizer {
  constructor(config = {}, emit = () => {}) {
    this.cfg = { ...GESTURE_BASE, ...config };
    this.emit = emit;
    this.reset();
  }

  setConfig(partial) {
    Object.assign(this.cfg, partial);
  }

  reset() {
    this.phase = 'waitOpen'; // waitOpen | open | closed | up | noface
    this.closedStart = 0;
    this.chained = false;
    this.marks = { intent: false, pause: false, rest: false };
    this.upStart = 0;
    this.upFired = false;
    this.lastSampleT = null;
    this.lastValidT = null;
    this.noDataSince = null;
    this.faceLost = false;
    this.lastIntentEnd = -Infinity;
    this.triple = [];
  }

  // s = { t, face, closure, up }
  update(s) {
    const t = s.t;
    if (!Number.isFinite(t) || (this.lastSampleT !== null && t <= this.lastSampleT)) {
      this.reset();
      return;
    }
    this.lastSampleT = t;
    const valid = !!s.face && typeof s.closure === 'number' && Number.isFinite(s.closure);
    if (!valid) {
      this._noData(t);
      return;
    }
    // Camera și timerul pot fi suspendate împreună. Primul cadru nou
    // trebuie să anuleze gestul vechi chiar dacă tick() nu a mai rulat.
    if (this.lastValidT !== null && t - this.lastValidT > this.cfg.maxGapMs) this._noData(t);
    if (this.noDataSince !== null) {
      this.noDataSince = null;
      if (this.faceLost) {
        this.faceLost = false;
        this.emit('faceFound', { t });
      }
    }
    this.lastValidT = t;
    const c = this.cfg;
    const x = s.closure;
    switch (this.phase) {
      case 'noface':
      case 'waitOpen':
        // După o pierdere a feței așteptăm ochii deschiși, ca să nu măsurăm un clipit pe jumătate.
        if (x < c.openThr && !(c.upEnabled && s.up >= c.upDownThr)) this.phase = 'open';
        break;
      case 'open':
        if (x >= c.closeThr) this._startClose(t);
        else if (this._upActive(s)) {
          this.phase = 'up';
          this.upStart = t;
          this.upFired = false;
          this.emit('upStart', { t });
        }
        break;
      case 'closed':
        this._marks(t);
        if (x < c.openThr) this._endClose(t);
        break;
      case 'up':
        if (x >= c.closeThr) {
          this._endUp(t);
          this._startClose(t);
        } else if (!c.upEnabled || !Number.isFinite(s.up) || s.up < c.upDownThr) {
          this._endUp(t);
          this.phase = 'open';
        } else if (!this.upFired && t - this.upStart >= c.upHoldMs) {
          this.upFired = true;
          this.emit('back', { t, ms: t - this.upStart });
        }
        break;
      default:
        this.phase = 'waitOpen';
    }
  }

  // Apelată periodic: prinde situația în care cadrele nu mai vin deloc (camera s-a blocat).
  tick(t) {
    if (this.lastSampleT === null) return;
    if (t - this.lastSampleT > this.cfg.maxGapMs) this._noData(t);
  }

  get status() {
    const t = this.lastSampleT ?? 0;
    return {
      phase: this.phase,
      closedMs: this.phase === 'closed' ? Math.max(0, t - this.closedStart) : 0,
      upMs: this.phase === 'up' ? Math.max(0, t - this.upStart) : 0,
      upFired: this.upFired,
      chained: this.chained,
      marks: { ...this.marks },
      faceLost: this.faceLost,
    };
  }

  _upActive(s) {
    const c = this.cfg;
    return c.upEnabled && Number.isFinite(s.up) && s.up >= c.upThr && s.closure < c.openThr;
  }

  _noData(t) {
    if (this.noDataSince === null) this.noDataSince = this.lastValidT ?? t;
    const gap = t - this.noDataSince;
    if (gap > this.cfg.maxGapMs) {
      if (this.phase === 'closed') this._cancelClose(t);
      if (this.phase === 'up') this._endUp(t);
      this.phase = 'noface';
      this.triple = [];
    }
    if (!this.faceLost && gap > this.cfg.faceLostMs) {
      this.faceLost = true;
      this.phase = 'noface';
      this.emit('faceLost', { t });
    }
  }

  _startClose(t) {
    this.phase = 'closed';
    this.closedStart = t;
    this.marks = { intent: false, pause: false, rest: false };
    this.chained = t - this.lastIntentEnd < this.cfg.cooldownMs;
    this.emit('closeStart', { t, chained: this.chained });
  }

  _marks(t) {
    const c = this.cfg;
    const m = this.marks;
    const ms = t - this.closedStart;
    if (!m.intent && ms >= c.intentMs) {
      m.intent = true;
      this.emit('intentReached', { t, chained: this.chained });
    }
    if (!m.pause && ms >= c.pauseMs) {
      m.pause = true;
      this.emit('pauseReached', { t });
    }
    if (!m.rest && ms >= c.restMs) {
      m.rest = true;
      this.emit('restReached', { t });
    }
  }

  _endClose(t) {
    const c = this.cfg;
    this._marks(t);
    const ms = t - this.closedStart;
    const startT = this.closedStart;
    const chained = this.chained;
    this.phase = 'open';
    let kind;
    if (ms < c.intentMs) kind = 'natural';
    else if (ms < c.pauseMs) kind = 'select';
    else if (ms < c.restMs) kind = 'pause';
    else kind = 'rest';

    let result = kind;
    let triple = null;
    if (kind === 'select') {
      const prev = this.triple[this.triple.length - 1];
      if (prev && startT - prev.end > c.tripleGapMs) this.triple = [];
      this.triple.push({ start: startT, end: t });
      this.lastIntentEnd = t;
      if (c.tripleEnabled && this.triple.length >= 3) {
        triple = this.triple.slice(-3);
        this.triple = [];
        result = 'triple';
      } else if (chained) {
        result = 'chained';
      }
    } else if (kind === 'pause' || kind === 'rest') {
      this.triple = [];
    }

    this.emit('closeEnd', { t, ms, kind, result, chained, startT });
    if (result === 'select') this.emit('select', { t, ms, startT });
    else if (result === 'triple') this.emit('triple', { t, starts: triple.map(e => e.start) });
    else if (kind === 'pause') this.emit('pauseToggle', { t, ms });
    else if (kind === 'rest') this.emit('rest', { t, ms });
  }

  _cancelClose(t) {
    const ms = t - this.closedStart;
    this.emit('closeEnd', { t, ms, kind: 'cancel', result: 'cancel', chained: this.chained, startT: this.closedStart });
  }

  _endUp(t) {
    this.emit('upEnd', { t, ms: t - this.upStart, fired: this.upFired });
  }
}
