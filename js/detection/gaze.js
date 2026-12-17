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
  const matrix = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n + 2 }, (_, j) => {
      const sum = rows.reduce((s, r, k) => s + r[i] * (j < n ? r[j] :
        targets[k][j === n ? 'x' : 'y'] - .5), 0);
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
  return matrix.map(row => row.slice(n));
}

function train(recordings) {
  const samples = recordings.map(r => middle(r.samples));
  const ref = middle(samples);
  if (!samples.every(s => aligned(s, ref))) return null;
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
  const weights = fit(samples.map(row), TRAIN, columns.map(c => c.penalty));
  return eyes => {
    if (!aligned(eyes, ref)) return { hint: 'Revino în poziția de la calibrare' };
    if (eyes.open < .56 * ref.open || Math.abs(eyes.diffX - ref.diffX) > .09 ||
        Math.abs(eyes.diffY - ref.diffY) > .065) return { hint: 'Aștept o privire stabilă' };
    const r = row(eyes);
    const axis = j => .5 + r.reduce((sum, v, i) => sum + v * weights[i][j], 0);
    return { x: axis(0), y: axis(1) };
  };
}

// Verificarea folosește alte ținte decât antrenarea. Erorile se raportează
// la dimensiunile tastelor reale, inclusiv după mărirea grilei la 3 × 3.
function evaluate(predict, tests, layout) {
  if (!predict || tests.length !== 5) return null;
  const { width, height, areaWidth, areaHeight, cols, rows } = layout;
  let dx = 0, dy = 0, distance = 0;
  for (const { target, samples } of tests) {
    const points = samples.map(predict).filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
    if (points.length < samples.length * .75) return null;
    const center = middle(points);
    const errorX = Math.abs(center.x - target.x), errorY = Math.abs(center.y - target.y);
    distance += Math.hypot(errorX * width, errorY * height);
    // Pe lângă eroarea sistematică, ținem cont și de tremurul în jurul țintei.
    dx = Math.max(dx, errorX + median(points.map(p => Math.abs(p.x - center.x))));
    dy = Math.max(dy, errorY + median(points.map(p => Math.abs(p.y - center.y))));
  }
  if (dx > areaWidth * .14 || dy > areaHeight * .14) return null;
  const zoom = dx > .36 * areaWidth / cols || dy > .36 * areaHeight / rows;
  const pitch = { w: areaWidth / cols, h: areaHeight / rows };
  return { predict, zoom, pitch, errorPx: Math.round(distance / tests.length) };
}

export class GazeCalibration {
  constructor(layout) {
    this.layout = layout;
    this.targets = [...TRAIN, ...layout.checks];
    this.index = 0;
    this.recordings = [];
    this.interrupt();
  }

  get target() { return this.targets[this.index]; }
  get checking() { return this.index >= TRAIN.length; }
  get done() { return this.index === this.targets.length; }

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
    const wait = this.index ? 450 : 850;
    const elapsed = t - this.start;
    if (elapsed < wait) return;
    this.samples.push(eyes);
    this.progress = Math.min(1, (elapsed - wait) / 450, this.samples.length / 7);
    if (this.progress < 1) return;
    this.recordings.push({ target: this.target, samples: this.samples });
    this.index++;
    this.interrupt();
    if (this.done) {
      const first = this.recordings.slice(0, TRAIN.length);
      const predict = train(first);
      this.result = evaluate(predict, this.recordings.slice(TRAIN.length), this.layout);
    }
  }
}
