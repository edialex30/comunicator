import test from 'node:test';
import assert from 'node:assert/strict';
import { GuidedMovementCalibration, validHeadPair } from '../js/movements.js';

function sequence() {
  const guide = new GuidedMovementCalibration();
  let t = 0;
  function hold(nose, frames, interval = 100) {
    for (let i = 0; i < frames; i++) guide.update({ t: t += interval, face: nose !== null, values: { nose } });
  }
  return { guide, hold };
}

test('trei secunde continue în centru, apoi două mișcări distincte, în ritmul persoanei', () => {
  for (const sign of [-1, 1]) {
    const { guide, hold } = sequence();
    hold(0.06, 30);
    assert.equal(guide.step, 'center');
    hold(0.06, 1);
    assert.equal(guide.step, 'left');
    hold(0.06, 350);
    assert.equal(guide.step, 'left');
    hold(0.06 + sign * .07, 10);
    assert.equal(guide.step, 'right');
    hold(0.06 + sign * .07, 30);
    hold(0.06, 10);
    assert.equal(guide.step, 'right');
    hold(0.06 - sign * .05, 10);
    assert.equal(guide.step, 'done');
    assert.ok(validHeadPair(guide.pair));
    assert.equal(Math.sign(guide.pair.left.span), sign);
  }
});

test('mișcarea în centru, pierderea feței și suspendarea reiau doar poziția curentă', () => {
  const { guide, hold } = sequence();
  hold(0, 25);
  hold(.06, 12);
  assert.equal(guide.step, 'center');
  hold(null, 1);
  hold(.06, 29);
  hold(.06, 1, 700);
  assert.equal(guide.progress, 0);
  hold(.06, 30);
  assert.equal(guide.step, 'left');
  hold(-.01, 7);
  guide.interrupt();
  hold(-.01, 4);
  assert.equal(guide.step, 'left');
  hold(-.01, 6);
  assert.equal(guide.step, 'right');
  hold(.13, 6);
  hold(NaN, 1);
  hold(.13, 4);
  assert.equal(guide.step, 'right');
  hold(.13, 6);
  assert.equal(guide.step, 'done');
});

test('privirea se calibrează cu fața spre ecran, separat de rotație și de sensul opus', () => {
  const guide = new GuidedMovementCalibration(['right', 'up', 'down']);
  let t = 0;
  const hold = (nose, iris, count = 11) => {
    for (let n = 0; n < count; n++) guide.update({ t: t += 100, face: true, values: { nose, iris } });
  };
  hold(0, null, 40);
  assert.equal(guide.step, 'center');
  hold(0, 0, 31);
  hold(-0.09, 0);
  assert.equal(guide.step, 'up');
  hold(-0.09, 0.06);
  hold(0, -0.06);
  assert.equal(guide.step, 'up');
  hold(0, 0.06, 6);
  guide.interrupt();
  hold(0, 0.06, 5);
  assert.equal(guide.step, 'up');
  hold(0, 0.06);
  hold(0, 0.06);
  assert.equal(guide.step, 'down');
  hold(0, -0.06);
  assert.equal(guide.step, 'done');
  assert.deepEqual(Object.keys(guide.pair), ['right', 'up', 'down']);
  assert.ok(guide.pair.up.span > 0 && guide.pair.down.span < 0);
});
