// Comenzi cu un singur gest, calibrate în poziția confortabilă a persoanei.
// Pentru cap învățăm și semnul mișcării: camera poate fi ținută în oricare orientare.
export const MOVEMENTS = {
  up: 'Privire în sus', down: 'Privire în jos', left: 'Cap spre stânga',
  right: 'Cap spre dreapta', blink: 'Închidere a ochilor',
};
export const ACTIONS = {
  off: 'Oprit', choose: 'Alege', next: 'Următoarea opțiune', previous: 'Opțiunea precedentă',
  home: 'Înapoi la tastatură', delete: 'Șterge o literă', space: 'Spațiu', speak: 'Rostește mesajul',
  pause: 'Pauză / reluare', phrases: 'Deschide expresiile',
};
const signals = {
  up: ['bsUp', 'iris'], down: ['bsDown', 'iris'], left: ['nose'], right: ['nose'], blink: ['bs', 'ear'],
};
const floors = { bsUp: 0.015, bsDown: 0.015, iris: 0.004, nose: 0.008, bs: 0.015, ear: 0.006 };
const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

export function trainMovement(id, resting, moving) {
  let best = null;
  for (const key of signals[id]) {
    const rest = resting.map(v => v[key]).filter(Number.isFinite);
    const move = moving.map(v => v[key]).filter(Number.isFinite);
    if (rest.length < 6 || move.length < 6) continue;
    const base = median(rest);
    const peak = median(move);
    const span = peak - base;
    if (['bsUp', 'bsDown', 'bs'].includes(key) && span <= 0) continue;
    if (key === 'iris' && (id === 'up' ? span <= 0 : span >= 0)) continue;
    if (key === 'ear' && span >= 0) continue;
    const noise = Math.max(floors[key], median(rest.map(v => Math.abs(v - base))) * 1.48,
      median(move.map(v => Math.abs(v - peak))) * 1.48);
    const separation = Math.abs(span) / noise;
    if (separation >= 4 && (!best || separation > best.separation)) best = { key, base, span, separation };
  }
  return best;
}

export const activeMovements = settings => Object.keys(MOVEMENTS).filter(id => settings.bindings[id] !== 'off');

export function headAnswerSettings(settings) {
  return {
    bindings: { up: 'off', down: 'off', blink: 'off', left: 'NU', right: 'DA' },
    holdMs: { left: settings.headLeftMs, right: settings.headRightMs },
    triggerPct: settings.headTriggerPct, releasePct: settings.headReleasePct,
  };
}

export function validHeadPair(pair) {
  return ['left', 'right'].every(id => {
    const p = pair?.[id];
    return p?.key === 'nose' && Number.isFinite(p.base) && Number.isFinite(p.span) && p.span !== 0;
  }) && pair.left.base === pair.right.base && Math.sign(pair.left.span) !== Math.sign(pair.right.span);
}

export class MovementInput {
  constructor(settings, samples) {
    this.settings = settings;
    this.samples = samples;
    this.ids = activeMovements(settings).filter(id => samples[id]);
    this.reset();
  }
  reset() {
    this.ready = false;
    this.held = null;
    this.last = -Infinity;
  }
  update(frame) {
    if (!frame.face || !frame.values || frame.t - this.last > 400) this.reset();
    this.last = frame.t;
    if (!frame.face || !frame.values || !this.ids.length) return;
    const levels = this.ids.map(id => {
      const { key, base, span } = this.samples[id];
      return Number.isFinite(frame.values[key]) ? (frame.values[key] - base) / span : NaN;
    });
    if (!levels.every(Number.isFinite)) { this.reset(); return; }
    if (levels.every(level => level < this.settings.releasePct / 100)) {
      this.held = null;
      this.ready = true;
      return;
    }
    if (!this.ready) return;
    const above = this.ids.filter((id, i) => levels[i] >= this.settings.triggerPct / 100);
    if (above.length > 1 || (this.held && above.length && above[0] !== this.held)) {
      this.reset();
      return;
    }
    if (!above.length) { this.held = null; return; }
    if (!this.held) {
      this.held = above[0];
      this.since = frame.t;
    }
    if (frame.t - this.since < this.settings.holdMs[this.held]) return;
    const action = this.settings.bindings[this.held];
    this.ready = false;
    this.held = null;
    return action;
  }
}
