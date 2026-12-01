// Teste pentru normalizarea semnalului și adaptarea lentă la oboseală.

import test from 'node:test';
import assert from 'node:assert/strict';
import { SignalProcessor, DEFAULT_CALIBRATION, fuse } from '../js/detection/signal.js';

const eyes = bs => ({ bsL: bs, bsR: bs, earL: 0.3, earR: 0.3, upL: 0.05, upR: 0.05, irisL: 0, irisR: 0 });

test('fuse: media ponderată ignoră măsurătorile cu pondere zero', () => {
  const feats = { bs: { open: 0, closed: 1, w: 1 }, ear: { open: 1, closed: 0, w: 0 } };
  assert.equal(fuse({ bs: 0.5, ear: 0 }, feats), 0.5);
  assert.equal(fuse({ bs: null, ear: 0 }, feats), null);
});

test('valorile se raportează la calibrare: deschis ≈ 0, închis ≈ 1', () => {
  const sp = new SignalProcessor(DEFAULT_CALIBRATION, { adaptive: false });
  let r;
  for (let i = 0; i < 3; i++) r = sp.process(eyes(0.06), i * 50);
  assert.ok(Math.abs(r.closure) < 0.01);
  for (let i = 3; i < 6; i++) r = sp.process(eyes(0.62), i * 50);
  assert.ok(Math.abs(r.closure - 1) < 0.01);
});

test('filtrul median elimină un singur cadru ciudat', () => {
  const sp = new SignalProcessor(DEFAULT_CALIBRATION, { adaptive: false });
  const out = [0.06, 0.06, 0.62, 0.06, 0.06].map((bs, i) => sp.process(eyes(bs), i * 50).closure);
  assert.ok(Math.max(...out.slice(2)) < 0.1, out.join(','));
});

test('adaptarea la pleoape lăsate e lentă și limitată la 25%', () => {
  const droop = 0.06 + 0.3 * (0.62 - 0.06); // „deschis”, dar mai lăsat (0,3 din distanță)
  const fixed = new SignalProcessor(DEFAULT_CALIBRATION, { adaptive: false });
  const adapt = new SignalProcessor(DEFAULT_CALIBRATION, { adaptive: true });
  let a;
  let f;
  for (let t = 0; t < 180000; t += 50) {
    f = fixed.process(eyes(droop), t);
    a = adapt.process(eyes(droop), t);
  }
  assert.ok(f.closure > 0.25, String(f.closure));
  assert.ok(a.closure < 0.15, String(a.closure));
  assert.equal(adapt.driftPercent(), 25);
  // Ochii închiși de-adevăratelea rămân „închiși”.
  let c;
  for (let i = 0; i < 3; i++) c = adapt.process(eyes(0.62), 180000 + i * 50);
  assert.ok(c.closure > 0.95);
});
