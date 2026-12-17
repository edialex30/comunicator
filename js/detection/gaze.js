// Toate țintele și predicțiile sunt fracții din fereastra vizibilă.
// Calibrarea aparține unei singure poziții a camerei și rămâne doar în memorie.
const TRAIN = [
  [.50, .50], [.08, .10], [.50, .10], [.92, .10], [.92, .50],
  [.92, .90], [.50, .90], [.08, .90], [.08, .50],
].map(([x, y]) => ({ x, y }));

const average = a => a.reduce((s, v) => s + v, 0) / a.length;
export function median(a) {
  const sorted = [...a].sort((a, b) => a - b);
  const mid = Math.floor(a.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function middle(samples) {
  return Object.fromEntries(Object.keys(samples[0]).map(k => [k, median(samples.map(s => s[k]))]));
}

export function readEyes(frame) {
  if (!frame.face) return { hint: 'Nu văd fața' };
  const eyes = frame.feats?.gaze;
  if (!eyes || eyes.size < .09) return { hint: 'Apropie puțin camera' };
  if (eyes.blink > .48 || eyes.open < .095) return { hint: 'Aștept ochii deschiși' };
  if (Math.abs(eyes.x) > .35 || Math.abs(eyes.y) > .31) return { hint: 'Privește ecranul' };
  return { eyes };
}

function aligned(eyes, ref) {
  const distance = Math.hypot(eyes.cx - ref.cx, eyes.cy - ref.cy);
  return distance < .16 * ref.size && Math.abs(eyes.size / ref.size - 1) < .16 &&
    Math.abs(eyes.roll - ref.roll) < .14 && Math.abs(eyes.yaw - ref.yaw) < .07 &&
    Math.abs(eyes.pitch - ref.pitch) < .055;
}

// Regresie liniară regularizată, cu două coloane de rezultat (x și y).
// Rezolvăm simultan cele două sisteme prin eliminare cu pivotare.
function fit(rows, targets, penalty) {
  const n = rows[0].length;
  const means = [average(targets.map(p => p.x)), average(targets.map(p => p.y))];
  const matrix = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n + 2 }, (_, j) => {
      const sum = rows.reduce((s, r, k) => s + r[i] * (j < n ? r[j] :
        targets[k][j === n ? 'x' : 'y'] - means[j - n]), 0);
      return sum + (i === j ? penalty[i] : 0);
    }));
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(matrix[k][i]) > Math.abs(matrix[p][i])) p = k;
    [matrix[i], matrix[p]] = [matrix[p], matrix[i]];
    const pivot = matrix[i][i];
    for (let j = i; j < n + 2; j++) matrix[i][j] /= pivot;
    for (let k = 0; k < n; k++) {
      if (k === i) continue;
      const scale = matrix[k][i];
      for (let j = i; j < n + 2; j++) matrix[k][j] -= scale * matrix[i][j];
    }
  }
  return { means, weights: matrix.map(row => row.slice(n)) };
}

function train(recordings, ref) {
  const samples = recordings.map(r => r.center);
  if (samples.length < 7) return null;
  // Poziția capului singură nu este o calibrare a ochilor.
  const spread = name => {
    const values = samples.map(s => s[name]);
    return Math.max(...values) - Math.min(...values);
  };
  if (spread('x') < .008 || spread('y') < .006) return null;

  // Ambii iriși dau semnalul principal. Scorurile de privire și poziția
  // nasului corectează mici deplasări, fără a amplifica un semnal constant.
  const scales = { x: .012, y: .009, lookX: .12, lookY: .12, yaw: .07, pitch: .055 };
  const columns = Object.keys(scales).map(name => {
    const center = average(samples.map(s => s[name]));
    const sd = Math.sqrt(average(samples.map(s => (s[name] - center) ** 2)));
    const scale = Math.max(scales[name], sd);
    // O măsurătoare care variază mult în timp ce ochii privesc același
    // punct primește o pondere mai mică. Un cadru izolat nu domină proba.
    const noise = recordings.map((r, i) =>
      median(r.samples.map(s => Math.abs(s[name] - samples[i][name]))) / scale);
    const penalty = .08 + noise.reduce((sum, d) => sum + d * d, 0);
    return { value: s => (s[name] - center) / scale, penalty };
  });
  const row = s => columns.map(c => c.value(s));
  const { weights, means } = fit(samples.map(row), recordings.map(r => r.target), columns.map(c => c.penalty));
  return eyes => {
    const hint = checkPose(eyes, ref);
    if (hint) return { hint };
    const r = row(eyes);
    const axis = j => means[j] + r.reduce((sum, v, i) => sum + v * weights[i][j], 0);
    return { x: axis(0), y: axis(1) };
  };
}

function checkPose(eyes, ref) {
  if (!aligned(eyes, ref)) return 'Revino în poziția de la calibrare';
  if (eyes.open < .56 * ref.open || Math.abs(eyes.diffX - ref.diffX) > .09 ||
      Math.abs(eyes.diffY - ref.diffY) > .065) return 'Aștept o privire stabilă';
}

function measure(predict, { target, samples }) {
  const points = samples.map(predict).filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (points.length < samples.length * .65) return null;
  const center = middle(points);
  // La scriere, filtrul folosește cel puțin trei cadre. Verificăm fluctuația
  // aceluiași semnal filtrat, nu salturile individuale de la cameră.
  const jitter = axis => median(points.slice(2).map((_, i) =>
    Math.abs(median(points.slice(i, i + 3).map(p => p[axis])) - center[axis])));
  const x = Math.abs(center.x - target.x), y = Math.abs(center.y - target.y);
  return { x, y, dx: x + jitter('x'), dy: y + jitter('y') };
}

// Verificarea folosește alte ținte decât antrenarea. Erorile se raportează
// la dimensiunile tastelor reale, inclusiv după mărirea grilei la 3 × 3.
function evaluate(predict, tests, layout) {
  if (!predict || tests.length !== 5) return {};
  const { width, height, areaWidth, areaHeight, cols, rows } = layout;
  const errors = tests.map(r => measure(predict, r));
  const failed = errors.map(e => !e || e.dx > areaWidth * .14 || e.dy > areaHeight * .14);
  if (failed.some(Boolean)) {
    return { retry: failed.filter(Boolean).length === 1 ? failed.indexOf(true) : null };
  }
  const pitch = { w: areaWidth / cols, h: areaHeight / rows };
  const zoom = errors.some(e => e.dx > .36 * pitch.w || e.dy > .36 * pitch.h);
  const errorPx = Math.round(average(errors.map(e => Math.hypot(e.x * width, e.y * height))));
  return { model: { predict, zoom, pitch, errorPx } };
}

// Pentru zone mari este suficient să distingem cele două sensuri ale unei
// axe. Măsurăm separarea față de centru și o verificăm pe alte fixări.
function zoneAxis(axis, training, checks) {
  const side = r => r.target[axis] - .5;
  const low = training.filter(r => side(r) < -.2);
  const high = training.filter(r => side(r) > .2);
  const center = training.filter(r => Math.abs(side(r)) < .07);
  const tests = checks.filter(r => Math.abs(side(r)) > .085);
  if (!low.length || !high.length || !center.length ||
      !tests.some(r => side(r) < 0) || !tests.some(r => side(r) > 0)) return null;

  const value = (rows, name) => median(rows.map(r => r.center[name]));
  const names = [axis, axis === 'x' ? 'lookX' : 'lookY'];
  let best;
  for (const name of names) {
    const zero = value(center, name);
    const a = value(low, name), b = value(high, name);
    const span = b - a;
    if (Math.abs(span) < (name === axis ? .005 : .025)) continue;
    const project = eyes => (eyes[name] - zero) / span;
    if ((zero - a) / span < .18 || (b - zero) / span < .18) continue;
    const noise = median(training.map(r => median(r.samples.map(s =>
      Math.abs(project(s) - project(r.center))))));
    if (noise > .24) continue;
    const hits = tests.map(r => Math.sign(side(r)) * median(r.samples.map(project)));
    if (hits.some(v => v < -.04) || hits.filter(v => v > .06).length < Math.ceil(tests.length * .75)) continue;
    const score = median(hits) / (.04 + noise);
    if (!best || score > best.score) best = { project, score, threshold: Math.max(.11, noise) };
  }
  if (!best) return null;
  return eyes => {
    const v = best.project(eyes);
    return Math.abs(v) < best.threshold ? .5 : v < 0 ? .25 : .75;
  };
}

function zones(training, checks, ref, axis) {
  const usable = checks.filter(r => !checkPose(r.center, ref));
  if (usable.length < checks.length - 1) return null;
  const x = axis !== 'y' && zoneAxis('x', training, usable);
  const y = axis !== 'x' && zoneAxis('y', training, usable);
  if (!x && !y) return null;
  const axes = x && y ? 'xy' : x ? 'x' : 'y';
  return {
    axes, pitch: { w: .4, h: .4 },
    predict(eyes) {
      const hint = checkPose(eyes, ref);
      if (hint) return { hint };
      return { x: x ? x(eyes) : .5, y: y ? y(eyes) : .5 };
    },
  };
}

function shortTargets(axis) {
  const end = v => axis === 'y' ? { x: .5, y: v } : { x: v, y: .5 };
  return [end(.16), end(.84), end(.21), end(.79), end(.5)];
}

export class GazeCalibration {
  constructor(layout, short = false) {
    this.layout = layout;
    this.axis = short ? (layout.height >= layout.width ? 'y' : 'x') : null;
    this.targets = this.axis ? shortTargets(this.axis) : [...TRAIN, ...layout.checks];
    this.index = 0;
    this.recordings = [];
    this.retry = null;
    this.result = null;
    this.interrupt();
  }

  get target() { return this.targets[this.index]; }
  get checking() { return this.index >= (this.axis ? 2 : TRAIN.length); }
  get done() { return this.index === this.targets.length; }

  finish() {
    const data = this.recordings;
    const training = this.axis ? [data[0], data[1], data[4]] : data.slice(0, TRAIN.length);
    const checks = this.axis ? data.slice(2, 4) : data.slice(TRAIN.length);
    const ref = middle(training.map(r => r.center));
    const good = training.filter(r => !checkPose(r.center, ref));
    if (good.length < (this.axis ? 3 : 5)) {
      this.problem = 'Poziția feței s-a schimbat. Sprijină telefonul și mișcă doar ochii.';
      return;
    }
    if (!this.axis) {
      const predict = train(good, ref);
      const { model, retry } = evaluate(predict, checks, this.layout);
      if (model) {
        model.waitForRest = this.retry !== null;
        this.result = model;
        return;
      }
      if (retry != null && this.retry === null) {
        // Repetăm cel mult o dată și păstrăm toate celelalte puncte.
        this.retry = TRAIN.length + retry;
        this.targets.push(this.targets[this.retry]);
        return;
      }
    }
    this.fallback = zones(good, checks, ref, this.axis);
    if (this.fallback) {
      // Ultimul punct al calibrării lungi poate cădea peste o zonă mare.
      this.fallback.waitForRest = !this.axis;
      return;
    }
    if (checks.some(r => checkPose(r.center, ref))) {
      this.problem = 'Poziția feței s-a schimbat la verificare. Sprijină telefonul la nivelul ochilor.';
    } else {
      this.problem = 'Apropie puțin telefonul și stai cu fața spre lumină. Urmărește punctul cu ochii până se mută.';
    }
  }

  interrupt() {
    this.start = this.last = null;
    this.progress = 0;
    this.samples = [];
  }

  update(frame) {
    if (this.done) return;
    const { eyes, hint } = readEyes(frame);
    const { t } = frame;
    if (!eyes || (this.last !== null && (t - this.last > 200 || t <= this.last))) this.interrupt();
    this.hint = hint;
    if (!eyes) return;
    this.start ??= t;
    this.last = t;
    // Lăsăm privirea să ajungă la punct înainte să măsurăm.
    const wait = !this.index ? 850 : this.axis || this.retry !== null ? 700 : 500;
    const elapsed = t - this.start;
    if (elapsed < wait) return;
    this.samples.push(eyes);
    this.progress = Math.min(1, (elapsed - wait) / (this.axis ? 650 : 450), this.samples.length / 7);
    if (this.progress < 1) return;
    this.recordings[this.retry ?? this.index] = {
      target: this.target, samples: this.samples, center: middle(this.samples),
    };
    this.index++;
    this.interrupt();
    if (this.done) this.finish();
  }
}
