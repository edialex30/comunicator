// Comenzi cu un singur gest, calibrate în poziția confortabilă a persoanei.
// Pentru cap învățăm și semnul mișcării: camera poate fi ținută în oricare orientare.
export const MOVEMENTS = {
  up: 'Privire în sus', down: 'Privire în jos', left: 'Cap spre stânga',
  right: 'Cap spre dreapta', blink: 'Închidere a ochilor',
};
export const FOUR_MOVEMENTS = Object.freeze({ left: 'previous', right: 'next', up: 'choose', down: 'edit', blink: 'off' });
export const ACTIONS = {
  off: 'Oprit', choose: 'Alege', next: 'Următoarea opțiune', previous: 'Opțiunea precedentă',
  home: 'Înapoi la tastatură', delete: 'Șterge o literă', space: 'Spațiu', speak: 'Rostește mesajul',
  pause: 'Pauză / reluare', phrases: 'Deschide expresiile', edit: 'Comenzile mesajului',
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

export function writingControls(settings, simple = false) {
  if (simple) return { ...settings, writeGesture: 'headEyes', bindings: FOUR_MOVEMENTS, autoScan: false };
  if (settings.writeGesture === 'headEyes') return { ...settings, bindings: settings.headEyeBindings, autoScan: settings.headEyeAutoScan };
  const canNavigate = settings.writeGesture === 'custom' && Object.values(settings.bindings).some(cmd => ['next', 'previous'].includes(cmd));
  return { ...settings, autoScan: settings.autoScan || !canNavigate };
}

export function headAnswerSettings(settings, left = 'NU', right = 'DA') {
  return {
    bindings: { up: 'off', down: 'off', blink: 'off', left, right },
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

// Fiecare pas cere o poziție stabilă, observată în cadre consecutive.
export class GuidedMovementCalibration {
  constructor(movements = ['left', 'right']) {
    this.steps = ['center', ...movements];
    this.gazeSteps = movements.filter(id => id === 'up' || id === 'down');
    this.step = 'center';
    this.pair = {};
    this.interrupt();
  }

  clearHold() {
    this.samples = [];
    this.progress = 0;
  }

  interrupt() {
    this.last = -Infinity;
    this.clearHold();
  }

  update(frame) {
    if (this.step === 'done') return;
    const nose = frame.values?.nose;
    if (!frame.face || !Number.isFinite(nose) || !Number.isFinite(frame.t)) {
      this.interrupt();
      return;
    }
    if (frame.t - this.last > 400 || frame.t <= this.last) this.clearHold();
    this.last = frame.t;
    const center = this.step === 'center';
    const gaze = this.gazeSteps.includes(this.step);
    const values = frame.values;
    if (center && this.gazeSteps.some(id => !signals[id].some(key => Number.isFinite(values[key])))) {
      this.interrupt();
      return;
    }
    if (!center && !gaze) {
      const offset = nose - this.base;
      const sameSide = this.step === 'right' && this.pair.left && Math.sign(offset) === Math.sign(this.pair.left.span);
      if (Math.abs(offset) < this.minTurn || sameSide) { this.clearHold(); return; }
    }
    if (gaze) {
      const direction = this.step === 'up' ? 1 : -1;
      const visible = signals[this.step].some(key => {
        const rest = this.eyeRest[key];
        if (!rest || !Number.isFinite(values[key])) return false;
        const delta = (values[key] - rest.base) * (key === 'iris' ? direction : 1);
        return delta >= 4 * rest.noise;
      });
      if (!visible || Math.abs(nose - this.base) >= this.minTurn) { this.clearHold(); return; }
    }
    // O mișcare în curs sau o schimbare de direcție pornește o fereastră nouă.
    if (this.samples.length && Math.abs(nose - this.samples[0].nose) > 0.024) this.clearHold();
    this.samples.push({ ...values, t: frame.t });
    const duration = center ? 3000 : 900;
    this.progress = Math.min(1, (frame.t - this.samples[0].t) / duration);
    if (this.progress < 1 || this.samples.length < 6) return;
    if (center) {
      this.neutral = this.samples;
      this.base = median(this.neutral.map(s => s.nose));
      const noise = median(this.neutral.map(s => Math.abs(s.nose - this.base))) * 1.48;
      this.minTurn = 4 * Math.max(floors.nose, noise);
      this.eyeRest = {};
      for (const key of new Set(this.gazeSteps.flatMap(id => signals[id]))) {
        const measured = this.neutral.map(v => v[key]).filter(Number.isFinite);
        if (measured.length < 6) continue;
        const base = median(measured);
        this.eyeRest[key] = { base, noise: Math.max(floors[key], median(measured.map(v => Math.abs(v - base))) * 1.48) };
      }
    } else {
      const sample = trainMovement(this.step, this.neutral, this.samples);
      if (!sample) { this.clearHold(); return; }
      this.pair[this.step] = sample;
    }
    this.step = this.steps[this.steps.indexOf(this.step) + 1] || 'done';
    this.clearHold();
  }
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
    this.neutralSince = null;
    this.last = -Infinity;
  }
  get progress() {
    return this.held ? (this.last - this.since) / this.settings.holdMs[this.held] : 0;
  }
  track(frame) {
    if (!frame.face || !frame.values || !Number.isFinite(frame.t) || frame.t <= this.last ||
        (this.settings.ignoreClosed && frame.values.bs >= .75)) {
      this.reset();
      return;
    }
    this.last = frame.t;
    if (!this.ids.length) return;
    const levels = this.ids.map(id => {
      const { key, base, span } = this.samples[id];
      return Number.isFinite(frame.values[key]) ? (frame.values[key] - base) / span : NaN;
    });
    if (!levels.every(Number.isFinite)) { this.reset(); return; }
    if (levels.every(level => level < this.settings.releasePct / 100)) {
      this.held = null;
      this.neutralSince ??= frame.t;
      if (frame.t - this.neutralSince >= (this.settings.neutralMs || 0)) this.ready = true;
      return;
    }
    this.neutralSince = null;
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
    return this.held;
  }
  update(frame) {
    if (frame.t - this.last > 400) this.reset();
    if (!this.track(frame)) return;
    if (frame.t - this.since < this.settings.holdMs[this.held]) return;
    const action = this.settings.bindings[this.held];
    this.ready = false;
    this.held = null;
    return action;
  }
}
