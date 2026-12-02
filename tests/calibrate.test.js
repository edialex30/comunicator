// Teste pentru calculul calibrării, pe date sintetice cu zgomot (reproductibil).

import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCalibration, countCloseHits, robust, dprime } from '../js/detection/calibrate.js';

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(r) {
  const u = 1 - r();
  const v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const NORMAL = {
  open: { bs: [0.05, 0.015], ear: [0.3, 0.008], up: [0.06, 0.02], iris: [0, 0.004] },
  closed: { bs: [0.75, 0.04], ear: [0.11, 0.01], up: [0.04, 0.02], iris: [0, 0.004] },
  up: { bs: [0.02, 0.01], ear: [0.34, 0.01], up: [0.55, 0.05], iris: [0.05, 0.006] },
};

function frames(r, P, t0, ms, stateAt, fps = 20, eyes = {}) {
  const out = [];
  const n = ([m, s]) => m + s * gauss(r);
  for (let t = 0; t < ms; t += 1000 / fps) {
    const st = stateAt(t);
    const p = P[st];
    const pl = eyes.left ? eyes.left(st) : p;
    const bs = n(p.bs);
    const ear = n(p.ear);
    const up = n(p.up);
    const iris = n(p.iris);
    out.push({
      t: t0 + t,
      feats: {
        bsL: eyes.left ? n(pl.bs) : bs + 0.01 * gauss(r),
        bsR: bs + 0.01 * gauss(r),
        earL: eyes.left ? n(pl.ear) : ear + 0.004 * gauss(r),
        earR: ear + 0.004 * gauss(r),
        upL: up,
        upR: up,
        irisL: iris,
        irisR: iris,
      },
    });
  }
  return out;
}

function session({ P = NORMAL, seed = 1, blinkMs = 200, withUp = true, eyes = {} } = {}) {
  const r = rng(seed);
  const blinks = [2000, 5000, 8000];
  const openFrames = frames(r, P, 0, 10000, t => (blinks.some(b => t >= b && t < b + blinkMs) ? 'closed' : 'open'), 20, eyes);
  const closeReps = [0, 1, 2].map(i => ({
    frames: frames(r, P, 20000 + i * 4000, 2800, t => (t >= 700 && t < 2300 ? 'closed' : 'open'), 20, eyes),
  }));
  const upReps = withUp
    ? [0, 1, 2].map(i => ({ frames: frames(r, P, 40000 + i * 4000, 2800, t => (t >= 600 && t < 2200 ? 'up' : 'open'), 20, eyes) }))
    : [];
  return { openFrames, closeReps, upReps };
}

test('date bune: calibrare reușită, praguri logice, clipiri naturale numărate', () => {
  const cal = computeCalibration(session());
  assert.equal(cal.ok, true, cal.reason);
  assert.ok(['excelentă', 'bună'].includes(cal.quality), cal.quality);
  assert.ok(cal.closure.openThr < cal.closure.closeThr);
  assert.ok(cal.closure.closeThr <= 0.8 && cal.closure.openThr >= 0.12);
  assert.equal(cal.naturalBlinks.count, 3);
  assert.equal(cal.intentMs, 600);
  assert.equal(cal.holds.hits, 3);
  assert.equal(cal.up.enabled, true, cal.up.reason);
  assert.equal(cal.suggestEyeMode, null);
});

test('clipit natural lent: pragul de selecție crește', () => {
  const cal = computeCalibration(session({ blinkMs: 550 }));
  assert.equal(cal.ok, true, cal.reason);
  assert.ok(cal.intentMs >= 700 && cal.intentMs <= 800, String(cal.intentMs));
  assert.ok(cal.warnings.some(w => w.includes('mai lent')));
});

test('ochii închiși nu se deosebesc de cei deschiși: calibrarea spune clar că nu a reușit', () => {
  const P = { ...NORMAL, closed: { bs: [0.07, 0.015], ear: [0.29, 0.008], up: [0.06, 0.02], iris: [0, 0.004] } };
  const cal = computeCalibration(session({ P }));
  assert.equal(cal.ok, false);
  assert.ok(cal.reason.length > 10);
});

test('ochi care se închid slab: merge, dar calitatea nu e „bună” și apare un avertisment', () => {
  const P = { ...NORMAL, closed: { bs: [0.12, 0.03], ear: [0.27, 0.01], up: [0.06, 0.02], iris: [0, 0.004] } };
  const cal = computeCalibration(session({ P }));
  if (cal.ok) {
    assert.ok(['acceptabilă', 'slabă'].includes(cal.quality), cal.quality);
    assert.ok(cal.warnings.length > 0);
  } else {
    assert.ok(cal.reason.length > 10);
  }
});

test('un clipit natural scurt într-o repetare nu trece drept ochi ținuți închiși', () => {
  const s = session();
  const r = rng(9);
  const blinkOnly = { frames: frames(r, NORMAL, 60000, 2800, t => (t >= 700 && t < 900 ? 'closed' : 'open')) };
  assert.equal(countCloseHits(s.openFrames, [s.closeReps[0], blinkOnly, s.closeReps[1]]), 2);
});

test('privitul în sus care nu se vede rămâne oprit', () => {
  const P = { ...NORMAL, up: NORMAL.open };
  const cal = computeCalibration(session({ P }));
  assert.equal(cal.ok, true, cal.reason);
  assert.equal(cal.up.enabled, false);
  assert.ok(cal.up.reason.length > 10);
});

test('dacă privitul în sus pare ochi închiși, rămâne oprit', () => {
  const P = { ...NORMAL, up: { bs: [0.7, 0.04], ear: [0.12, 0.01], up: [0.55, 0.05], iris: [0.05, 0.006] } };
  const cal = computeCalibration(session({ P }));
  assert.equal(cal.up.enabled, false);
});

test('fără pasul de privit în sus: calibrarea merge, privitul în sus e oprit', () => {
  const cal = computeCalibration(session({ withUp: false }));
  assert.equal(cal.ok, true);
  assert.equal(cal.up.enabled, false);
  assert.equal(cal.up.skipped, true);
});

test('un ochi care nu se închide: se vede în comparația pe ochi', () => {
  const eyes = { left: () => NORMAL.open };
  const cal = computeCalibration(session({ eyes }));
  assert.equal(cal.ok, true, cal.reason);
  assert.equal(cal.perEye.left, null);
  assert.ok(cal.perEye.right > 3);
});

test('countCloseHits numără repetările reușite', () => {
  const s = session();
  assert.equal(countCloseHits(s.openFrames, s.closeReps), 3);
  const bad = { frames: s.openFrames.slice(0, 35) };
  assert.equal(countCloseHits(s.openFrames, [s.closeReps[0], bad, s.closeReps[1]]), 2);
});

test('statisticile robuste ignoră câteva valori extreme', () => {
  const s = robust([1, 1, 1, 1, 1, 1, 1, 1, 50], 0.01);
  assert.equal(s.median, 1);
  assert.ok(s.sd < 0.05);
  assert.ok(dprime({ median: 0, sd: 1 }, { median: 6, sd: 1 }) === 6);
});

test('se poate calibra doar privirea în sus, fără nicio închidere voluntară a ochilor', () => {
  const s = { ...session(), closeReps: [], gazeOnly: true };
  const cal = computeCalibration(s);
  assert.equal(cal.ok, true, cal.reason);
  assert.equal(cal.up.enabled, true);
  assert.equal(cal.gazeOnly, true);
  assert.equal(computeCalibration({ ...s, upReps: [] }).ok, false);
});
