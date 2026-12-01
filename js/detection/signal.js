// Transformă valorile brute în două semnale raportate la ochii lui:
//   closure: 0 = ochii lui deschiși, 1 = ochii lui închiși (din calibrare)
//   up:      0 = privește ecranul,   1 = privește în sus
// Fiecare semnal combină două măsurători (blendshape + geometria ochiului), ponderate după cât
// de bine le-a separat calibrarea. Fără DOM — se testează în Node.

import { combineEyes } from './features.js';

export const CLOSURE_KEYS = Object.freeze(['bs', 'ear']);
export const UP_KEYS = Object.freeze(['bsUp', 'iris']);

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

// Valori tipice, folosite până la prima calibrare. Privitul în sus e oprit până e calibrat.
export const DEFAULT_CALIBRATION = deepFreeze({
  version: 1,
  createdAt: null,
  isDefault: true,
  eyeMode: 'both',
  closure: {
    feats: { bs: { open: 0.06, closed: 0.62, w: 1 }, ear: { open: 0.3, closed: 0.12, w: 0 } },
    closeThr: 0.6,
    openThr: 0.4,
    dprime: null,
  },
  // La „up”, câmpul „closed” înseamnă nivelul când privește în sus.
  up: {
    feats: { bsUp: { open: 0.08, closed: 0.55, w: 1 }, iris: { open: 0, closed: 0.08, w: 0 } },
    thr: 0.6,
    downThr: 0.4,
    enabled: false,
    dprime: null,
    reason: 'Privitul în sus nu e încă calibrat.',
  },
  intentMs: 600,
  quality: null,
  warnings: [],
});

// Potrivită pe valorile generate de simulator, ca simularea să meargă fără calibrare.
export const SIM_CALIBRATION = deepFreeze({
  version: 1,
  createdAt: null,
  isDefault: true,
  isSim: true,
  eyeMode: 'both',
  closure: {
    feats: { bs: { open: 0.05, closed: 0.8, w: 1 }, ear: { open: 0.3, closed: 0.1, w: 1 } },
    closeThr: 0.6,
    openThr: 0.4,
    dprime: null,
  },
  up: {
    feats: { bsUp: { open: 0.06, closed: 0.56, w: 1 }, iris: { open: 0, closed: 0.06, w: 1 } },
    thr: 0.6,
    downThr: 0.4,
    enabled: true,
    dprime: null,
    reason: '',
  },
  intentMs: 600,
  quality: null,
  warnings: [],
});

export function normalize(x, open, closed) {
  const span = closed - open;
  if (typeof x !== 'number' || !Number.isFinite(x) || Math.abs(span) < 1e-9) return null;
  return (x - open) / span;
}

// Media ponderată a valorilor normalizate. `opens` poate înlocui nivelul „deschis” (adaptare).
export function fuse(values, feats, opens) {
  let num = 0;
  let den = 0;
  for (const k in feats) {
    const f = feats[k];
    if (!f || !(f.w > 0)) continue;
    const open = opens && opens[k] != null ? opens[k] : f.open;
    const n = normalize(values[k], open, f.closed);
    if (n == null) continue;
    num += f.w * n;
    den += f.w;
  }
  return den > 0 ? num / den : null;
}

function median3(a, b, c) {
  return Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
}

export class SignalProcessor {
  constructor(cal = DEFAULT_CALIBRATION, opts = {}) {
    this.eyeMode = opts.eyeMode || 'both';
    this.adaptive = opts.adaptive !== false;
    this.setCalibration(cal);
  }

  setCalibration(cal) {
    this.cal = cal || DEFAULT_CALIBRATION;
    this.reset();
  }

  setOptions(o = {}) {
    if (o.eyeMode) this.eyeMode = o.eyeMode;
    if (typeof o.adaptive === 'boolean') {
      this.adaptive = o.adaptive;
      if (!o.adaptive) this.base = {};
    }
  }

  reset() {
    this.hist = [];
    this.lastT = null;
    this.lastClosedT = -Infinity;
    this.base = {};
  }

  // Fără față în cadru: golim filtrul, ca valorile vechi să nu se amestece cu cele noi.
  noData() {
    this.hist = [];
  }

  process(features, t) {
    const v = combineEyes(features, this.eyeMode);
    const raw = fuse(v, this.cal.closure.feats, this.adaptive ? this.adaptedOpens() : null);
    if (this.lastT != null && t - this.lastT > 300) this.hist = [];
    let closure = raw;
    if (raw == null) {
      this.hist = [];
    } else {
      this.hist.push(raw);
      if (this.hist.length > 3) this.hist.shift();
      if (this.hist.length === 3) closure = median3(this.hist[0], this.hist[1], this.hist[2]);
    }
    const up = fuse(v, this.cal.up.feats, null);
    if (this.adaptive && closure != null) this._learn(v, closure, t);
    this.lastT = t;
    return { closure, up, rawClosure: raw, values: v };
  }

  // Urmărește lent (τ = 60 s) nivelul ochilor deschiși, doar când ochii sunt clar deschiși
  // de cel puțin o secundă. Schimbarea e limitată la 25% din distanța deschis–închis.
  _learn(v, closure, t) {
    if (closure >= this.cal.closure.openThr) {
      this.lastClosedT = t;
      return;
    }
    if (t - this.lastClosedT < 1000) return;
    const dt = this.lastT == null ? 50 : Math.min(250, Math.max(0, t - this.lastT));
    const a = dt / 60000;
    for (const k of CLOSURE_KEYS) {
      const f = this.cal.closure.feats[k];
      if (!f || !(f.w > 0) || typeof v[k] !== 'number') continue;
      const b = this.base[k] ?? f.open;
      this.base[k] = b + a * (v[k] - b);
    }
  }

  adaptedOpens() {
    const out = {};
    for (const k of CLOSURE_KEYS) {
      const f = this.cal.closure.feats[k];
      if (!f || this.base[k] == null) continue;
      const lim = 0.25 * Math.abs(f.closed - f.open);
      out[k] = Math.min(f.open + lim, Math.max(f.open - lim, this.base[k]));
    }
    return out;
  }

  // Cât s-a mutat nivelul „deschis”, în procente din distanța deschis–închis (pentru afișare).
  driftPercent() {
    const opens = this.adaptedOpens();
    let num = 0;
    let den = 0;
    for (const k of CLOSURE_KEYS) {
      const f = this.cal.closure.feats[k];
      if (!f || !(f.w > 0) || opens[k] == null) continue;
      num += (f.w * (opens[k] - f.open)) / (f.closed - f.open);
      den += f.w;
    }
    return den ? Math.round((100 * num) / den) : 0;
  }
}
