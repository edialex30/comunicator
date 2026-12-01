// Extrage din rezultatul MediaPipe valorile de care avem nevoie, separat pentru fiecare ochi.
// „Stâng” / „drept” înseamnă ochiul persoanei, nu al celui care se uită la imagine.
// Fără DOM — se testează în Node.

// Indici din rețeaua de 478 de puncte a feței (MediaPipe Face Landmarker).
export const EYE_POINTS = Object.freeze({
  right: { outer: 33, inner: 133, top: [160, 159, 158], bottom: [144, 145, 153], iris: 468 },
  left: { outer: 263, inner: 362, top: [387, 386, 385], bottom: [373, 374, 380], iris: 473 },
});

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
// iris = cât de sus e irisul față de linia colțurilor ochiului: pozitiv = privește în sus.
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
  return { ear, iris };
}

export function extractFeatures(lm, blend, width, height) {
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
    bsL: num(blend.eyeBlinkLeft),
    bsR: num(blend.eyeBlinkRight),
    upL: num(blend.eyeLookUpLeft),
    upR: num(blend.eyeLookUpRight),
    earL: l.ear,
    earR: r.ear,
    irisL: l.iris,
    irisR: r.iris,
    box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
    eyes,
  };
}

// Combină cei doi ochi după modul ales: media lor (implicit) sau doar unul.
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
    iris: pick(f.irisL, f.irisR),
  };
}
