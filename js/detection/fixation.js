import { median, readEyes } from './gaze.js';
import { DoubleBlinkInput } from './double-blink.js';

function inside(p, key, margin) {
  return Math.abs(p.x - key.x) <= key.w * margin && Math.abs(p.y - key.y) <= key.h * margin;
}

class GazeTracker {
  constructor(model) {
    this.model = model;
    this.waitForRest = model.waitForRest;
  }

  reset() {
    this.restSince = this.key = this.hint = null;
    this.window = [];
  }

  track(frame) {
    const { t } = frame;
    const { eyes, hint } = readEyes(frame);
    const raw = eyes ? this.model.predict(eyes) : { hint };
    if (!Number.isFinite(raw.x) || !Number.isFinite(raw.y)) {
      this.reset();
      this.hint = raw.hint;
      return;
    }
    this.hint = null;
    this.window.push({ ...raw, t });
    while (this.window.length > 3 && t - this.window[0].t > 130) this.window.shift();
    if (this.window.length < 3) return;
    const p = { x: median(this.window.map(v => v.x)), y: median(this.window.map(v => v.y)) };

    if (this.waitForRest) {
      const resting = this.model.axes ?
        (this.model.axes.includes('x') && p.x === .5) || (this.model.axes.includes('y') && p.y === .5) :
        p.y >= 0 && p.y < this.keys[0].y - this.keys[0].h / 2;
      if (!resting) this.restSince = null;
      else this.restSince ??= t;
      if (this.restSince !== null && t - this.restSince >= 100) this.waitForRest = false;
      else this.hint = this.model.axes ? 'Privește centrul ecranului' : 'Privește mesajul pentru a începe';
      return;
    }

    // Evităm oscilațiile la marginea unei taste. Pe grila mărită urmează
    // încă o confirmare, așa că acceptăm o variație mai mare.
    if (!this.key || !inside(p, this.key, this.zoom ? .78 : .49)) {
      this.key = this.keys.find(k => inside(p, k, this.zoom ? .5 : .43));
    }
    return this.key?.id;
  }
}

export class GazeInput extends DoubleBlinkInput {
  constructor(model, gapMs, enlarge = false) {
    super(new GazeTracker(model), gapMs);
    this.enlarge = model.zoom || enlarge;
  }

  get waitForRest() { return this.tracker.waitForRest; }

  setLayout({ page, keys }) {
    this.tracker.keys = keys;
    this.zoom = this.tracker.zoom = this.enlarge && page === 'letters';
    // O pereche de clipiri aparține unui singur ecran, chiar dacă tasta
    // următoare apare în același loc.
    this.reset(200);
  }
}
