import { median, readEyes } from './gaze.js';

function inside(p, key, margin) {
  return Math.abs(p.x - key.x) <= key.w * margin && Math.abs(p.y - key.y) <= key.h * margin;
}

export class GazeInput {
  constructor(model, duration, enlarge = false) {
    this.model = model;
    this.duration = duration;
    this.enlarge = model.zoom || enlarge;
    this.waitForRest = model.waitForRest;
    this.reset();
  }

  setLayout({ page, keys }) {
    this.keys = keys;
    this.zoom = this.enlarge && page === 'letters';
    // În zona mărită aceeași literă poate rămâne sub privire. Orice altă
    // tastă apărută în acel loc are nevoie de o nouă fixare.
    this.previous = this.locked && this.landing ? {
      ...this.landing, ...this.model.pitch, allowed: page === 'zoom' ? this.locked.id : null,
    } : null;
    // După o schimbare de ecran privirea trebuie să aibă timp să se mute.
    this.reset(this.previous ? 230 : 420);
    this.locked = null;
  }

  clearHold() {
    this.held = null;
    this.progress = 0;
    this.since = null;
  }

  reset(delay = 0) {
    this.clearHold();
    this.wait = delay;
    this.resumeAt = this.last = this.away = null;
    this.restSince = null;
    this.window = [];
    // Păstrăm blocarea tastei scrise chiar dacă persoana clipește.
  }

  update(frame) {
    const { t } = frame;
    const { eyes, hint } = readEyes(frame);
    const raw = eyes ? this.model.predict(eyes) : { hint };
    this.hint = raw.hint;
    if (!Number.isFinite(raw.x) || !Number.isFinite(raw.y)) {
      this.reset(this.wait);
      return;
    }
    if (this.last !== null && (t <= this.last || t - this.last > 200)) this.reset(this.wait);
    this.last = t;
    this.resumeAt ??= t + this.wait;
    if (t < this.resumeAt) return;
    this.wait = 0;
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

    if (this.locked) {
      if (inside(p, this.locked, .61)) this.away = null;
      else this.away ??= t;
      if (this.away !== null && t - this.away >= 110) this.locked = null;
    }
    if (this.previous) {
      if (inside(p, this.previous, .54)) this.away = null;
      else this.away ??= t;
      if (this.away !== null && t - this.away >= 75) this.previous = null;
    }

    // Între două litere, în modul direct, nu pornim nicio selecție.
    // La mărire admitem mai multă variație, fiindcă urmează o a doua alegere.
    let key = this.keys.find(k => k.id === this.held && inside(p, k, this.zoom ? .78 : .49));
    if (!key) {
      this.clearHold();
      key = this.keys.find(k => inside(p, k, this.zoom ? .5 : .43));
    }
    if (!key) return this.clearHold();
    if (key.id === this.locked?.id) {
      if (t - this.selectedAt > 700) this.hint = 'Pentru repetare, privește mesajul și revino';
      return this.clearHold();
    }
    if (this.previous && key.id !== this.previous.allowed) {
      this.hint = 'Privește mijlocul, apoi revino';
      return this.clearHold();
    }
    if (this.held !== key.id) {
      this.held = key.id;
      this.since = t;
    }
    const minMs = key.slow || key.id === 'clear' || key.id === 'resume' ? 850 : 0;
    const ms = this.zoom ? Math.max(220, this.duration * .7) : Math.max(minMs, this.duration);
    this.progress = Math.min(1, (t - this.since) / ms);
    if (this.progress < 1) return;
    // Un singur cadru aberant la final amână alegerea. La deplasarea
    // privirii, mediana iese din tastă și anulează progresul.
    if (!inside(raw, key, this.zoom ? 1 : .65)) return;
    if (!this.zoom && !inside(p, key, .44)) return this.clearHold();
    this.locked = key;
    this.selectedAt = t;
    this.landing = p;
    this.away = null;
    this.clearHold();
    return key.id;
  }
}
