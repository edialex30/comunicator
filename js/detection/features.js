// Măsurători ale ochilor și capului din rezultatul MediaPipe.
// „Stâng” / „drept” înseamnă ochiul persoanei, nu al celui care se uită la imagine.
// Fără DOM — se testează în Node.

// Indici din rețeaua de 478 de puncte a feței (MediaPipe Face Landmarker).
export const EYE_POINTS = Object.freeze({
  right: { outer: 33, inner: 133, top: [160, 159, 158], bottom: [144, 145, 153], iris: 468 },
  left: { outer: 263, inner: 362, top: [387, 386, 385], bottom: [373, 374, 380], iris: 473 },
});

// Marginile feței la nivelul pomeților și vârful nasului, pentru rotația capului.
export const HEAD_POINTS = Object.freeze({ edgeA: 234, edgeB: 454, nose: 1 });

const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function blendshapeMap(classifications) {
  const out = {};
  const cats = classifications && classifications.categories;
  if (!cats) return out;
  for (const c of cats) out[c.categoryName] = c.score;
  return out;
}

function dist(a, b, w, h) {
  return Math.hypot((a.x - b.x) * w, (a.y - b.y) * h);
}

// EAR = deschiderea ochiului (distanța pleoapelor / lățimea ochiului): mică = ochi închis.
// iris = cât de sus e irisul față de linia colțurilor ochiului: pozitiv = privește în sus,
// negativ = privește în jos.
function eyeMetrics(lm, eye, w, h) {
  const o = lm[eye.outer];
  const i = lm[eye.inner];
  if (!o || !i) return { ear: null, iris: null };
  const width = dist(o, i, w, h);
  if (!(width > 1e-6)) return { ear: null, iris: null };
  let v = 0;
  for (let k = 0; k < eye.top.length; k++) {
    const a = lm[eye.top[k]];
    const b = lm[eye.bottom[k]];
    if (!a || !b) return { ear: null, iris: null };
    v += dist(a, b, w, h);
  }
  const ear = v / eye.top.length / width;
  const ir = lm[eye.iris];
  const iris = ir ? (((o.y + i.y) / 2) * h - ir.y * h) / width : null;
  // Axe locale de la stânga la dreapta imaginii, indiferent de ochi.
  // Proiecția în acest reper compensează înclinarea și distanța camerei.
  if (!ir || width < 14) return { ear, iris };
  const sign = eye === EYE_POINTS.right ? 1 : -1;
  const ux = sign * (i.x - o.x) * w / width;
  const uy = sign * (i.y - o.y) * h / width;
  const dx = (ir.x - (o.x + i.x) / 2) * w / width;
  const dy = (ir.y - (o.y + i.y) / 2) * h / width;
  return { ear, iris, x: dx * ux + dy * uy, y: dy * ux - dx * uy };
}

function gazeMetrics(lm, blend, r, l, w, h) {
  const a = lm[33], b = lm[263], n = lm[1];
  if (!a || !b || !n || ![r.x, r.y, l.x, l.y, r.ear, l.ear].every(Number.isFinite)) return null;
  const dx = (b.x - a.x) * w, dy = (b.y - a.y) * h;
  const span = Math.hypot(dx, dy);
  if (span < 50) return null;
  const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
  const nx = (n.x - cx) * w, ny = (n.y - cy) * h;
  const sample = {
    x: (r.x + l.x) / 2, y: (r.y + l.y) / 2,
    diffX: r.x - l.x, diffY: r.y - l.y,
    lookX: ((blend.eyeLookOutLeft ?? 0) - (blend.eyeLookInLeft ?? 0) +
            (blend.eyeLookInRight ?? 0) - (blend.eyeLookOutRight ?? 0)) / 2,
    lookY: ((blend.eyeLookDownLeft ?? 0) + (blend.eyeLookDownRight ?? 0) -
            (blend.eyeLookUpLeft ?? 0) - (blend.eyeLookUpRight ?? 0)) / 2,
    yaw: (nx * dx + ny * dy) / (span * span),
    pitch: (ny * dx - nx * dy) / (span * span),
    cx, cy, size: span / w, roll: dy / span,
    open: Math.min(l.ear, r.ear),
    blink: Math.max(blend.eyeBlinkLeft ?? 0, blend.eyeBlinkRight ?? 0),
  };
  return Object.values(sample).every(Number.isFinite) ? sample : null;
}

// Rotația capului stânga–dreapta, în grade, din matricea de poziție a feței dată de MediaPipe.
// A treia coloană a rotației e direcția în care „privește” fața. Matricea vine de obicei pe
// coloane; o recunoaștem după locul translației (fața e la zeci de centimetri de cameră, deci
// translația nu e zero). Semnul nu contează: calibrarea învață singură care parte e stânga.
export function headYaw(matrix) {
  const d = matrix && matrix.data;
  if (!d || d.length < 16) return null;
  const colMajor = Math.abs(d[14]) >= Math.abs(d[11]);
  const fx = colMajor ? d[8] : d[2];
  const fz = d[10];
  if (!Number.isFinite(fx) || !Number.isFinite(fz) || (fx === 0 && fz === 0)) return null;
  return (Math.atan2(fx, Math.abs(fz)) * 180) / Math.PI;
}

// Unde e vârful nasului între marginile feței, ca fracție din lățimea feței:
// 0 = capul drept, crește într-o parte când capul se întoarce. Merge și fără matrice.
export function noseOffset(lm, w, h) {
  const a = lm[HEAD_POINTS.edgeA];
  const b = lm[HEAD_POINTS.edgeB];
  const n = lm[HEAD_POINTS.nose];
  if (!a || !b || !n) return null;
  const vx = (b.x - a.x) * w;
  const vy = (b.y - a.y) * h;
  const len2 = vx * vx + vy * vy;
  if (!(len2 > 1e-9)) return null;
  const mx = ((a.x + b.x) / 2) * w;
  const my = ((a.y + b.y) / 2) * h;
  return ((n.x * w - mx) * vx + (n.y * h - my) * vy) / len2;
}

export function extractFeatures(lm, blend, width, height, matrix = null) {
  const r = eyeMetrics(lm, EYE_POINTS.right, width, height);
  const l = eyeMetrics(lm, EYE_POINTS.left, width, height);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let k = 0; k < lm.length; k++) {
    const p = lm[k];
    if (p.x < x0) x0 = p.x;
    if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.y > y1) y1 = p.y;
  }
  const corners = [lm[33], lm[133], lm[362], lm[263]].filter(Boolean);
  const eyes = corners.length
    ? {
        x0: Math.min(...corners.map(p => p.x)),
        x1: Math.max(...corners.map(p => p.x)),
        y: corners.reduce((s, p) => s + p.y, 0) / corners.length,
      }
    : null;
  return {
    gaze: gazeMetrics(lm, blend, r, l, width, height),
    bsL: num(blend.eyeBlinkLeft),
    bsR: num(blend.eyeBlinkRight),
    upL: num(blend.eyeLookUpLeft),
    upR: num(blend.eyeLookUpRight),
    downL: num(blend.eyeLookDownLeft),
    downR: num(blend.eyeLookDownRight),
    earL: l.ear,
    earR: r.ear,
    irisL: l.iris,
    irisR: r.iris,
    yaw: num(headYaw(matrix)),
    nose: num(noseOffset(lm, width, height)),
    box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
    eyes,
  };
}

// Combină cei doi ochi după modul ales: media lor (implicit) sau doar unul.
// Valorile capului nu țin de un ochi anume și trec neschimbate.
export function combineEyes(f, mode = 'both') {
  const pick = (l, r) => {
    if (mode === 'left') return l ?? r;
    if (mode === 'right') return r ?? l;
    if (l == null) return r;
    if (r == null) return l;
    return (l + r) / 2;
  };
  return {
    bs: pick(f.bsL, f.bsR),
    ear: pick(f.earL, f.earR),
    bsUp: pick(f.upL, f.upR),
    bsDown: pick(f.downL ?? null, f.downR ?? null),
    iris: pick(f.irisL, f.irisR),
    yaw: num(f.yaw),
    nose: num(f.nose),
  };
}
