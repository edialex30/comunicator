// Calculează pragurile din datele înregistrate la calibrare, raportate la ochii lui:
// cât de deschiși îi sunt ochii de obicei, cât de închiși când îi ține închiși la cerere,
// cât durează clipitul lui natural și dacă privitul în sus se distinge sigur.
// Fără DOM — se testează în Node.

import { combineEyes } from './features.js';
import { fuse, DEFAULT_CALIBRATION } from './signal.js';

// Abaterea minimă presupusă pentru fiecare măsurătoare (zgomotul camerei).
const FLOORS = { bs: 0.015, ear: 0.006, bsUp: 0.015, iris: 0.004 };
const MODES = ['both', 'left', 'right'];

const asc = (a, b) => a - b;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const r2 = x => Math.round(x * 100) / 100;
const r3 = x => Math.round(x * 1000) / 1000;
const r5 = x => Math.round(x * 100000) / 100000;

export function quantile(sorted, q) {
  if (!sorted.length) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

// Mediană și abatere „robustă” (MAD), ca puținele valori ciudate să nu strice rezultatul.
export function robust(values, floor = 0) {
  const a = values.filter(isNum).sort(asc);
  if (a.length < 3) return null;
  const median = quantile(a, 0.5);
  const dev = a.map(v => Math.abs(v - median)).sort(asc);
  return { n: a.length, median, sd: Math.max(1.4826 * quantile(dev, 0.5), floor) };
}

// Cât de bine se separă două grupuri (în abateri standard). Peste 3 = foarte bine.
export function dprime(o, c) {
  if (!o || !c) return 0;
  return Math.abs(c.median - o.median) / Math.sqrt((o.sd * o.sd + c.sd * c.sd) / 2);
}

// Duratele închiderilor complete dintr-o serie {t, n}.
export function closureDurations(series, closeThr, openThr) {
  const out = [];
  let start = null;
  for (const p of series) {
    if (!isNum(p.n)) continue;
    if (start === null) {
      if (p.n >= closeThr) start = p.t;
    } else if (p.n < openThr) {
      out.push(p.t - start);
      start = null;
    }
  }
  return out;
}

export function longestClosure(series, closeThr, openThr) {
  let best = 0;
  let start = null;
  let last = null;
  for (const p of series) {
    if (!isNum(p.n)) continue;
    last = p.t;
    if (start === null) {
      if (p.n >= closeThr) start = p.t;
    } else if (p.n < openThr) {
      best = Math.max(best, p.t - start);
      start = null;
    }
  }
  if (start !== null && last !== null) best = Math.max(best, last - start);
  return best;
}

// Cea mai lungă porțiune continuă (în ms) în care cadrele îndeplinesc condiția.
export function longestRunMs(vals, pred) {
  let best = -1;
  let start = null;
  let prevT = null;
  let dt = null;
  for (const x of vals) {
    if (prevT !== null && x.t - prevT > 400) start = null;
    if (prevT !== null && x.t > prevT) dt = dt === null ? x.t - prevT : Math.min(dt, x.t - prevT);
    if (pred(x)) {
      if (start === null) start = x.t;
      best = Math.max(best, x.t - start);
    } else start = null;
    prevT = x.t;
  }
  return best < 0 ? 0 : best + (dt ?? 50);
}

// O repetare contează doar dacă ochii s-au văzut clar (z ≥ 5) cel puțin 0,3 s la rând —
// un cadru zgomotos sau un clipit natural scurt nu ajung.
const HIT_Z = 5;
const HIT_MS = 300;

function strongFrames(vals) {
  const strong = vals.filter(x => x.z >= HIT_Z);
  const hit = longestRunMs(vals, x => x.z >= HIT_Z) >= HIT_MS;
  if (!hit) return { hit, frames: [] };
  const ref = quantile(strong.map(x => x.z).sort(asc), 0.5);
  return { hit, frames: vals.filter(x => x.z >= Math.max(HIT_Z, 0.5 * ref)) };
}

// Pragurile se pun în spațiul dintre „aproape toate” valorile de jos și „aproape toate” cele de sus.
function splitThresholds(nLow, nHigh, minGap) {
  const lo = quantile(nLow, 0.99);
  const hi = quantile(nHigh, 0.1);
  const gapOk = hi - lo >= minGap;
  let thr;
  let low;
  if (gapOk) {
    thr = lo + 0.55 * (hi - lo);
    low = lo + 0.3 * (hi - lo);
  } else {
    const mid = (lo + hi) / 2;
    thr = mid + 0.05;
    low = mid - 0.05;
  }
  thr = clamp(thr, 0.3, 0.8);
  low = clamp(low, 0.12, thr - 0.08);
  return { thr, low, gapOk };
}

function featureStats(openStats, highValues, keys, mustIncrease) {
  const feats = {};
  for (const k of keys) {
    const o = openStats[k];
    const c = robust(highValues.map(v => v[k]), FLOORS[k]);
    const wrongWay = mustIncrease && o && c && c.median <= o.median;
    if (!o || !c || wrongWay) {
      feats[k] = { open: o ? o.median : 0, closed: c ? c.median : 1, w: 0, dprime: 0 };
      continue;
    }
    const d = dprime(o, c);
    feats[k] = { open: o.median, closed: c.median, w: d >= 2 ? d * d : 0, dprime: d };
  }
  return feats;
}

function roundFeats(feats) {
  const out = {};
  for (const [k, f] of Object.entries(feats)) {
    out[k] = { open: r5(f.open), closed: r5(f.closed), w: r2(f.w), dprime: r2(f.dprime) };
  }
  return out;
}

function fail(eyeMode, reason, extra = {}) {
  return { ok: false, eyeMode, reason, closure: { dprime: 0 }, ...extra };
}

function computeUp(upReps, clean, sel, cFeats, openThr, closeThr) {
  const base = JSON.parse(JSON.stringify(DEFAULT_CALIBRATION.up));
  if (!upReps || !upReps.length) {
    return { ...base, enabled: false, skipped: true, reason: 'Privitul în sus nu a fost calibrat.' };
  }
  const s = {
    bsUp: robust(clean.map(o => o.v.bsUp), FLOORS.bsUp),
    iris: robust(clean.map(o => o.v.iris), FLOORS.iris),
  };
  const zUp = v =>
    Math.max(
      s.bsUp && isNum(v.bsUp) ? (v.bsUp - s.bsUp.median) / s.bsUp.sd : -Infinity,
      s.iris && isNum(v.iris) ? (v.iris - s.iris.median) / s.iris.sd : -Infinity,
    );
  const upFrames = [];
  let hits = 0;
  let total = 0;
  let closedLooking = 0;
  for (const rep of upReps) {
    const vals = (rep.frames || [])
      .filter(fr => fr && fr.feats)
      .map(fr => {
        const v = sel(fr);
        return { t: fr.t, v, z: zUp(v), n: fuse(v, cFeats) };
      });
    total += vals.length;
    closedLooking += vals.filter(x => isNum(x.n) && x.n >= closeThr && x.z >= 3).length;
    // Contează doar cadrele cu ochii deschiși: privitul în sus nu are voie să pară clipit.
    // Păstrăm axa timpului: un clipit întrerupe o privire, chiar dacă ulterior ochii se redeschid.
    const s2 = strongFrames(vals.map(x => isNum(x.n) && x.n < openThr ? x : { ...x, z: -Infinity }));
    if (s2.hit) {
      hits++;
      upFrames.push(...s2.frames);
    }
  }
  if (hits < 2) {
    return { ...base, enabled: false, hits, reason: 'Privitul în sus nu s-a văzut clar, așa că rămâne doar clipitul.' };
  }
  const feats = featureStats(s, upFrames.map(x => x.v), ['bsUp', 'iris'], true);
  if (!(feats.bsUp.w > 0) && !(feats.iris.w > 0)) {
    return { ...base, enabled: false, hits, reason: 'Privitul în sus nu se distinge destul, așa că rămâne doar clipitul.' };
  }
  const nOpen = clean.map(o => fuse(o.v, feats)).filter(isNum).sort(asc);
  const nUp = upFrames.map(x => fuse(x.v, feats)).filter(isNum).sort(asc);
  const { thr, low, gapOk } = splitThresholds(nOpen, nUp, 0.3);
  const d = dprime(robust(nOpen, 0.02), robust(nUp, 0.02));
  let enabled = gapOk && d >= 3;
  let reason = enabled ? '' : 'Privitul în sus nu se distinge destul de sigur, așa că rămâne doar clipitul.';
  if (total && closedLooking / total > 0.3) {
    enabled = false;
    reason = 'Când privește în sus, ochii par închiși, așa că privitul în sus rămâne oprit.';
  }
  return { feats: roundFeats(feats), thr: r3(thr), downThr: r3(low), enabled, dprime: r2(d), hits, reason };
}

function computeForMode(input, mode, opts) {
  const sel = fr => combineEyes(fr.feats, mode);
  const open = (input.openFrames || []).filter(fr => fr && fr.feats).map(fr => ({ t: fr.t, v: sel(fr) }));
  if (open.length < 30) return fail(mode, 'Prea puține date cu ochii deschiși. Fața trebuie să se vadă bine tot timpul.');

  // 1) Ochii deschiși: întâi scoatem clipirile naturale (valori mult peste mediană), cu vecinii lor.
  const s0 = {
    bs: robust(open.map(o => o.v.bs), FLOORS.bs),
    ear: robust(open.map(o => o.v.ear), FLOORS.ear),
  };
  const zClose = (v, s) =>
    Math.max(
      s.bs && isNum(v.bs) ? (v.bs - s.bs.median) / s.bs.sd : -Infinity,
      s.ear && isNum(v.ear) ? (s.ear.median - v.ear) / s.ear.sd : -Infinity,
    );
  const drop = new Set();
  open.forEach((o, i) => {
    if (zClose(o.v, s0) > 4) for (let k = i - 2; k <= i + 2; k++) drop.add(k);
  });
  const clean = open.filter((o, i) => !drop.has(i));
  if (clean.length < 20) return fail(mode, 'Ochii nu au stat destul de liniștiți la pasul 1. Repetați calibrarea.');
  const s1 = {
    bs: robust(clean.map(o => o.v.bs), FLOORS.bs),
    ear: robust(clean.map(o => o.v.ear), FLOORS.ear),
  };
  if (!s1.bs && !s1.ear) return fail(mode, 'Nu am primit date despre ochi.');

  if (input.gazeOnly) {
    // Folosim poziția de repaus pentru a filtra pleoapele închise. Nu cerem clipiri la comandă.
    const closure = JSON.parse(JSON.stringify(DEFAULT_CALIBRATION.closure));
    if (s1.bs) {
      closure.feats.bs = { open: s1.bs.median, closed: s1.bs.median + 0.56, w: 1 };
    } else {
      closure.feats.bs.w = 0;
      closure.feats.ear = { open: s1.ear.median, closed: s1.ear.median - 0.18, w: 1 };
    }
    const up = computeUp(input.upReps, clean, sel, closure.feats, closure.openThr, closure.closeThr);
    if (!up.enabled) return fail(mode, 'Nu am putut deosebi privirea în sus de privirea spre ecran. Repoziționați telefonul sau încercați scrierea cu însoțitor.');
    return {
      ok: true, version: 1, gazeOnly: true, createdAt: Date.now(), eyeMode: mode,
      quality: up.dprime >= 5 ? 'excelentă' : 'bună', closure, up,
      intentMs: DEFAULT_CALIBRATION.intentMs, warnings: [],
    };
  }

  // 2) Ochii închiși la cerere: din fiecare repetare păstrăm cadrele clar închise.
  const closed = [];
  const reps = [];
  for (const rep of input.closeReps || []) {
    const vals = (rep.frames || [])
      .filter(fr => fr && fr.feats)
      .map(fr => {
        const v = sel(fr);
        return { t: fr.t, v, z: zClose(v, s1) };
      });
    const s2 = strongFrames(vals);
    reps.push({ hit: s2.hit });
    if (s2.hit) closed.push(...s2.frames);
  }
  const hits = reps.filter(r => r.hit).length;
  if (hits < 2) {
    return fail(mode, 'Nu am văzut clar ochii închiși. Verificați lumina și poziția telefonului, apoi repetați calibrarea.', {
      holds: { reps: reps.length, hits },
    });
  }

  // 3) Fiecare măsurătoare: nivel deschis / închis și cât de bine le separă.
  const feats = featureStats(s1, closed.map(x => x.v), ['bs', 'ear'], false);
  if (!(feats.bs.w > 0) && !(feats.ear.w > 0)) {
    return fail(mode, 'Diferența dintre ochii deschiși și închiși e prea mică. Încercați mai multă lumină pe față.');
  }

  // 4) Pragurile pe semnalul combinat (0 = deschis, 1 = închis).
  const nOpen = clean.map(o => fuse(o.v, feats)).filter(isNum).sort(asc);
  const nClosed = closed.map(x => fuse(x.v, feats)).filter(isNum).sort(asc);
  const { thr: closeThr, low: openThr, gapOk } = splitThresholds(nOpen, nClosed, 0.25);
  const fusedD = dprime(robust(nOpen, 0.02), robust(nClosed, 0.02));

  // 5) Clipitul lui natural: dacă e lent, pragul pentru selecție crește.
  const series = open.map(o => ({ t: o.t, n: fuse(o.v, feats) }));
  const naturals = closureDurations(series, closeThr, openThr);
  const maxNatural = naturals.length ? Math.max(...naturals) : 0;
  const minIntent = opts.minIntentMs ?? 600;
  const maxIntent = opts.maxIntentMs ?? 1500;
  const intentMs = clamp(Math.max(minIntent, Math.round((1.3 * maxNatural) / 50) * 50), minIntent, maxIntent);

  // 6) Cât a ținut ochii închiși la cerere.
  const holds = (input.closeReps || [])
    .map(rep =>
      longestClosure(
        (rep.frames || []).filter(fr => fr && fr.feats).map(fr => ({ t: fr.t, n: fuse(sel(fr), feats) })),
        closeThr,
        openThr,
      ),
    )
    .filter(h => h > 0)
    .sort(asc);
  const medHold = holds.length ? quantile(holds, 0.5) : 0;

  // 7) Privitul în sus (opțional).
  const up = computeUp(input.upReps, clean, sel, feats, openThr, closeThr);

  const warnings = [];
  if (!gapOk) warnings.push('Ochii deschiși și cei închiși se deosebesc puțin, deci detecția poate greși. Mai multă lumină pe față ar ajuta.');
  if (maxNatural > minIntent / 1.3) {
    warnings.push(`Clipitul lui natural e mai lent (${(maxNatural / 1000).toFixed(2).replace('.', ',')} s), așa că pragul pentru selecție a crescut.`);
  }
  if (medHold && medHold < intentMs + 200) warnings.push('La calibrare a ținut ochii închiși foarte puțin timp.');
  if (hits < reps.length) warnings.push(`Ochii închiși s-au văzut clar la ${hits} din ${reps.length} repetări.`);

  let quality;
  if (fusedD >= 5 && gapOk) quality = 'excelentă';
  else if (fusedD >= 3 && gapOk) quality = 'bună';
  else if (fusedD >= 2) quality = 'acceptabilă';
  else quality = 'slabă';

  return {
    ok: true,
    version: 1,
    createdAt: Date.now(),
    isDefault: false,
    eyeMode: mode,
    closure: { feats: roundFeats(feats), closeThr: r3(closeThr), openThr: r3(openThr), dprime: r2(fusedD) },
    up,
    intentMs,
    quality,
    warnings,
    naturalBlinks: { count: naturals.length, maxMs: Math.round(maxNatural) },
    holds: { medianMs: Math.round(medHold), reps: reps.length, hits },
  };
}

// Câte repetări cu ochii închiși s-au văzut clar (folosit în timpul calibrării, ca să mai
// cerem o repetare când una a fost ratată).
export function countCloseHits(openFrames, closeReps, eyeMode = 'both') {
  const res = computeForMode({ openFrames, closeReps, upReps: [] }, eyeMode, {});
  if (res.ok) return res.holds.hits;
  return res.holds ? res.holds.hits : 0;
}

// input: { openFrames, closeReps: [{frames}], upReps: [{frames}], eyeMode }
// Fiecare cadru: { t, feats } cu valorile brute pentru fiecare ochi (vezi features.js).
export function computeCalibration(input, opts = {}) {
  const want = input.eyeMode || 'both';
  const res = {};
  for (const m of MODES) {
    try {
      res[m] = computeForMode(input, m, opts);
    } catch (e) {
      res[m] = fail(m, String((e && e.message) || e));
    }
  }
  const chosen = res[want];
  const score = r => input.gazeOnly ? r.up.dprime : r.closure.dprime;
  const good = MODES.map(m => res[m])
    .filter(r => r.ok)
    .sort((a, b) => score(b) - score(a));
  let suggest = null;
  if (good.length) {
    const best = good[0];
    if (!chosen.ok) suggest = best.eyeMode;
    else if (best.eyeMode !== want && score(chosen) < 3 && score(best) > 1.5 * score(chosen)) {
      suggest = best.eyeMode;
    }
  }
  chosen.perEye = Object.fromEntries(MODES.map(m => [m, res[m].ok ? score(res[m]) : null]));
  chosen.suggestEyeMode = suggest;
  chosen.alternative = suggest ? res[suggest] : null;
  return chosen;
}
