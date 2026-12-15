// Teste pentru recunoașterea gesturilor, pe secvențe simulate.
// Rulare: node --test tests/

import test from 'node:test';
import assert from 'node:assert/strict';
import { GestureRecognizer } from '../js/detection/gestures.js';

const BASE = { closeThr: 0.6, openThr: 0.4, upEnabled: true, upThr: 0.6, upDownThr: 0.4 };

// segments: [{ ms, c, up, face:false, gap:true }] — c poate fi și funcție de indexul cadrului.
function simulate(segments, { fps = 30, cfg = {} } = {}) {
  const events = [];
  const g = new GestureRecognizer({ ...BASE, ...cfg }, (type, d) => events.push({ type, ...d }));
  const segs = [{ ms: 500, c: 0 }, ...segments, { ms: 400, c: 0 }];
  const bounds = [];
  let total = 0;
  for (const s of segs) {
    total += s.ms;
    bounds.push(total);
  }
  const dt = 1000 / fps;
  for (let k = 0; k * dt < total; k++) {
    const t = k * dt;
    const s = segs[bounds.findIndex(b => t < b)];
    if (s.gap) {
      g.tick(t);
      continue;
    }
    const face = s.face !== false;
    const c = typeof s.c === 'function' ? s.c(k) : s.c;
    g.update({ t, face, closure: face ? c : null, up: s.up ?? 0 });
  }
  const of = type => events.filter(e => e.type === type);
  return { events, of, count: type => of(type).length };
}

test('clipitul natural scurt e ignorat', () => {
  const r = simulate([{ ms: 150, c: 1 }]);
  assert.equal(r.count('closeStart'), 1);
  assert.equal(r.of('closeEnd')[0].kind, 'natural');
  assert.equal(r.count('select'), 0);
  assert.equal(r.count('intentReached'), 0);
});

test('ochii ținuți închiși 0,8 s fac o selecție', () => {
  const r = simulate([{ ms: 800, c: 1 }]);
  assert.equal(r.count('select'), 1);
  assert.equal(r.count('intentReached'), 1);
  assert.ok(Math.abs(r.of('select')[0].ms - 800) <= 40);
  assert.equal(r.count('pauseToggle'), 0);
});

test('ținuți 2,5 s fac pauză, nu selecție', () => {
  const r = simulate([{ ms: 2500, c: 1 }]);
  assert.equal(r.count('pauseToggle'), 1);
  assert.equal(r.count('select'), 0);
  assert.equal(r.count('pauseReached'), 1);
});

test('peste 6 s înseamnă odihnă, nu comutare de pauză', () => {
  const r = simulate([{ ms: 7000, c: 1 }]);
  assert.equal(r.count('rest'), 1);
  assert.equal(r.count('pauseToggle'), 0);
  assert.equal(r.count('restReached'), 1);
});

test('dacă fața se pierde în timpul clipitului, clipitul se anulează', () => {
  const r = simulate([{ ms: 300, c: 1 }, { ms: 500, face: false }, { ms: 300, c: 1 }]);
  assert.equal(r.count('select'), 0);
  assert.ok(r.of('closeEnd').some(e => e.kind === 'cancel'));
});

test('o pierdere scurtă a feței (150 ms) nu strică selecția', () => {
  const r = simulate([{ ms: 400, c: 1 }, { ms: 150, face: false }, { ms: 400, c: 1 }]);
  assert.equal(r.count('select'), 1);
  assert.ok(r.of('select')[0].ms > 900);
});

test('dacă nu mai vin cadre deloc, clipitul se anulează și se anunță fața pierdută', () => {
  const r = simulate([{ ms: 300, c: 1 }, { ms: 800, gap: true }, { ms: 300, c: 0 }]);
  assert.equal(r.count('select'), 0);
  assert.ok(r.of('closeEnd').some(e => e.kind === 'cancel'));
  assert.equal(r.count('faceLost'), 1);
  assert.equal(r.count('faceFound'), 1);
});

test('revenirea camerei înainte de următorul tick nu confirmă un clipit sau o pauză', () => {
  for (const gap of [450, 2200, 7000]) {
    const events = [];
    const g = new GestureRecognizer(BASE, (type, data) => events.push({ type, ...data }));
    const frame = (t, closure) => g.update({ t, face: true, closure, up: 0 });
    frame(0, 0);
    frame(100, 1);
    frame(350, 1);
    frame(350 + gap, 0);
    assert.deepEqual(events.filter(e => e.type === 'closeEnd').map(e => e.result), ['cancel']);
    assert.equal(events.some(e => ['select', 'pauseToggle', 'rest'].includes(e.type)), false);
    assert.equal(g.status.phase, 'open');
  }
});

test('după o întrerupere, privirea ținută în sus cere mai întâi revenirea la repaus', () => {
  const events = [];
  const g = new GestureRecognizer(BASE, type => events.push(type));
  const frame = (t, up) => g.update({ t, face: true, closure: 0, up });
  frame(0, 0);
  frame(50, 1);
  for (let t = 600; t <= 1800; t += 50) frame(t, 1);
  assert.ok(!events.includes('back'));
  frame(1850, 0);
  for (let t = 1900; t <= 3000; t += 50) frame(t, 1);
  assert.equal(events.filter(type => type === 'back').length, 1);
});

test('răcirea: o închidere începută imediat după o selecție nu mai selectează', () => {
  const r = simulate([{ ms: 800, c: 1 }, { ms: 300, c: 0 }, { ms: 800, c: 1 }], { cfg: { tripleEnabled: false } });
  assert.equal(r.count('select'), 1);
  assert.deepEqual(
    r.of('closeEnd').map(e => e.result),
    ['select', 'chained'],
  );
});

test('trei clipiri ținute, rapide = CHEAMĂ', () => {
  const r = simulate([
    { ms: 800, c: 1 },
    { ms: 400, c: 0 },
    { ms: 800, c: 1 },
    { ms: 400, c: 0 },
    { ms: 800, c: 1 },
  ]);
  assert.equal(r.count('triple'), 1);
  assert.equal(r.of('triple')[0].starts.length, 3);
  assert.equal(r.count('select'), 1, 'doar prima clipire a selectat (aplicația o anulează la CHEAMĂ)');
});

test('trei clipiri rare nu fac CHEAMĂ, ci trei selecții', () => {
  const r = simulate([
    { ms: 800, c: 1 },
    { ms: 2000, c: 0 },
    { ms: 800, c: 1 },
    { ms: 2000, c: 0 },
    { ms: 800, c: 1 },
  ]);
  assert.equal(r.count('triple'), 0);
  assert.equal(r.count('select'), 3);
});

test('zgomotul în jurul pragului nu produce clipiri multiple', () => {
  const r = simulate([{ ms: 1000, c: k => (k % 2 ? 0.55 : 0.65) }]);
  assert.equal(r.count('closeStart'), 1);
  assert.equal(r.count('select'), 1);
});

test('privit în sus ținut = Înapoi, o singură dată', () => {
  const r = simulate([{ ms: 1500, c: 0, up: 1 }]);
  assert.equal(r.count('back'), 1);
});

test('privit în sus scurt nu face nimic', () => {
  const r = simulate([{ ms: 500, c: 0, up: 1 }]);
  assert.equal(r.count('back'), 0);
});

test('privitul în sus cu ochii închiși e ignorat', () => {
  const r = simulate([{ ms: 1500, c: 1, up: 1 }]);
  assert.equal(r.count('back'), 0);
  assert.equal(r.count('select'), 1);
});

test('cu privitul în sus dezactivat nu apare Înapoi', () => {
  const r = simulate([{ ms: 1500, c: 0, up: 1 }], { cfg: { upEnabled: false } });
  assert.equal(r.count('back'), 0);
  assert.equal(r.count('upStart'), 0);
});

test('la 15 cadre pe secundă rezultatele sunt aceleași', () => {
  assert.equal(simulate([{ ms: 800, c: 1 }], { fps: 15 }).count('select'), 1);
  assert.equal(simulate([{ ms: 150, c: 1 }], { fps: 15 }).count('select'), 0);
  assert.equal(simulate([{ ms: 2500, c: 1 }], { fps: 15 }).count('pauseToggle'), 1);
});

test('dacă pornim cu ochii închiși, nu se măsoară un clipit pe jumătate', () => {
  const events = [];
  const g = new GestureRecognizer(BASE, type => events.push(type));
  for (let t = 0; t < 1000; t += 50) g.update({ t, face: true, closure: 1, up: 0 });
  for (let t = 1000; t < 1500; t += 50) g.update({ t, face: true, closure: 0, up: 0 });
  assert.ok(!events.includes('select'));
  assert.ok(!events.includes('closeStart'));
});
