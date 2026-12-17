import test from 'node:test';
import assert from 'node:assert/strict';
import { grid, zoneGrid } from '../js/gaze-board.js';
import { Keyboard } from '../js/keyboard.js';
import { extractFeatures } from '../js/detection/features.js';
import { GazeCalibration, readEyes } from '../js/detection/gaze.js';
import { GazeInput } from '../js/detection/fixation.js';

const alphabet = 'AĂÂBCDEFGHIÎJKLMNOPQRSȘTȚUVWXYZ';
const rest = { x: .55, y: .16 };

function layout(portrait = false, page = 'letters', anchor) {
  const { cols, rows, keys } = grid(page, portrait, anchor);
  const areaWidth = .96, areaHeight = .7;
  const cells = keys.map(({ id, col, row, span }) => ({
    id, x: .02 + (col + span / 2) * areaWidth / cols, y: .28 + (row + .5) * areaHeight / rows,
    w: span * areaWidth / cols, h: areaHeight / rows,
  }));
  return {
    width: portrait ? 390 : 1366, height: portrait ? 844 : 768,
    areaWidth, areaHeight, cols, rows, page, keys: cells,
    checks: [cells[1], cells[(rows - 2) * cols + 1], cells[(rows - 1) * cols - 2], cells[cols - 2], rest],
  };
}

test('orice tastă poate fi mărită la margine sau în centru, fără duplicate', () => {
  for (const portrait of [true, false]) {
    const home = grid('letters', portrait);
    assert.equal(home.keys.slice(0, 31).map(k => k.id).join(''), alphabet);
    assert.equal(home.keys.length, 36);
    for (const { id } of home.keys) {
      const area = grid('zoom', portrait, id);
      assert.equal(area.cols, 3);
      assert.equal(area.rows, 3);
      assert.ok(area.keys.some(k => k.id === id));
      assert.equal(new Set(area.keys.map(k => k.id)).size, area.keys.length);
    }
  }
});

// Geometrie sintetică în pixeli. Deplasăm ambii iriși, fără a muta capul.
function landmarks(x, y, angle = 0, scale = 1, lid = 9) {
  const lm = Array.from({ length: 478 }, () => ({ x: .5, y: .5 }));
  const c = Math.cos(angle) * scale, s = Math.sin(angle) * scale;
  function put(i, dx, dy) {
    lm[i] = { x: .5 + (dx * c - dy * s) / 1280, y: .5 + (dx * s + dy * c) / 720 };
  }
  put(1, 0, 72);
  for (const [cx, left, right, iris, tops, bottoms] of [
    [-80, 33, 133, 468, [160,159,158], [144,145,153]],
    [80, 362, 263, 473, [385,386,387], [380,374,373]],
  ]) {
    put(left, cx - 30, 0);
    put(right, cx + 30, 0);
    put(iris, cx + 60 * x, 60 * y);
    for (let k = 0; k < 3; k++) {
      put(tops[k], cx + 15 * (k - 1), -lid);
      put(bottoms[k], cx + 15 * (k - 1), lid);
    }
  }
  return lm;
}

test('poziția binoculară păstrează ambele axe la rotație și schimbarea scării', () => {
  for (const [angle, size] of [[0, 1], [.2, .8], [-.3, 1.3]]) {
    const lm = landmarks(-.083, .04, angle, size);
    const { gaze } = extractFeatures(lm, {}, 1280, 720);
    assert.ok(Math.abs(gaze.x + .083) < 1e-8);
    assert.ok(Math.abs(gaze.y - .04) < 1e-8);
    assert.ok(Math.abs(gaze.diffX) < 1e-8 && Math.abs(gaze.diffY) < 1e-8);
    assert.ok(Math.abs(gaze.pitch - 72 / 220) < 1e-8);
    assert.equal(extractFeatures(lm.slice(0, 470), {}, 1280, 720).gaze, null);
    lm[473].x = NaN;
    assert.equal(extractFeatures(lm, {}, 1280, 720).gaze, null);
  }
  assert.equal(extractFeatures(landmarks(0, 0, 0, .2), {}, 1280, 720).gaze, null);
});

function sample({ x, y }, t, mirror = 1) {
  // Amestec între axe și zgomot determinist, inclusiv câte un cadru aberant.
  const dx = x - .5, dy = y - .5;
  return {
    x: .016 + mirror * (.135 * dx + .023 * dy) + .0013 * Math.sin(t) + (t % 520 === 0 ? .022 : 0),
    y: .01 + .095 * dy - .01 * dx + .0012 * Math.cos(t),
    lookX: -.32 * dx, lookY: .27 * dy, diffX: .01, diffY: .004,
    yaw: .02, pitch: .31, roll: .02, cx: .5, cy: .4, size: .2, open: .3, blink: .05,
  };
}

const frame = (t, gaze) => ({ t, face: !!gaze, feats: gaze && {
  gaze, bsL: gaze.blink, bsR: gaze.blink, earL: gaze.open, earR: gaze.open,
} });

function calibrate({ area = layout(), mirror = 1, bias = 0, constant = false } = {}) {
  const guide = new GazeCalibration(area);
  assert.equal(guide.targets.length, 9 + area.checks.length);
  for (let t = 0; t < 30000 && !guide.done; t += 40) {
    const { x, y } = guide.target;
    const target = constant ? rest : { x: x + (guide.checking ? bias : 0), y };
    guide.update(frame(t, sample(target, t, mirror)));
  }
  assert.ok(guide.done);
  return guide.result;
}

test('verificarea separată activează mărirea sau respinge calibrarea slabă', () => {
  const model = calibrate();
  assert.equal(model.zoom, false);
  assert.ok(model.errorPx < 14);
  const average = calibrate({ bias: .08 });
  assert.equal(average.zoom, true);
  assert.ok(average.errorPx > 80);
  assert.equal(calibrate({ bias: .19 }), null);
  assert.equal(calibrate({ constant: true }), null);
  assert.equal(calibrate({ area: { ...layout(), checks: [] } }), null);
  const eyes = sample(rest, 20);
  assert.ok(model.predict({ ...eyes, cx: .61 }).hint);
  assert.ok(model.predict({ ...eyes, diffY: .1 }).hint);
  assert.ok(model.predict({ ...eyes, open: .14 }).hint);
});

test('doar rotirea capului cu irișii nemișcați nu poate înlocui urmărirea ochilor', () => {
  const guide = new GazeCalibration(layout());
  for (let t = 0; t < 30000 && !guide.done; t += 40) {
    const { x, y } = guide.target;
    guide.update(frame(t, { ...sample(rest, 20), yaw: (x - .5) * .13, pitch: .31 + (y - .5) * .11 }));
  }
  assert.ok(guide.done);
  assert.equal(guide.result, null);
});

test('de la reperele camerei până la literă, fără scoruri auxiliare de privire', () => {
  const area = layout(true);
  const guide = new GazeCalibration(area);
  let t = 0;
  const gazeAt = ({ x, y }, closed = false) => {
    const lm = landmarks(-.08 * (x - .5), .082 * (y - .5), 0, 1, closed ? 2 : 9);
    const feats = extractFeatures(lm, {}, 1280, 720);
    return { t: t += 50, face: true, feats };
  };
  while (!guide.done && t < 30000) guide.update(gazeAt(guide.target));
  assert.equal(guide.result.zoom, false);
  const input = new GazeInput(guide.result, 400);
  input.setLayout(area);
  const editor = new Keyboard();
  for (const id of 'ȘTIU') {
    const key = area.keys.find(k => k.id === id);
    for (let i = 0; i < 28; i++) {
      const label = input.update(gazeAt(key, [18, 19, 24, 25].includes(i)));
      if (label) editor.apply({ action: 'letter', label });
    }
  }
  assert.equal(editor.text, 'Știu');
});

test('la calibrare se ignoră deplasarea inițială, clipirile și cadrele lipsă', () => {
  const guide = new GazeCalibration(layout());
  const eyes = sample(guide.target, 20);
  const feed = (t, value) => guide.update(frame(t, value));
  for (let t = 0; t <= 1200; t += 50) feed(t, eyes);
  assert.ok(guide.progress > 0);
  feed(1250, { ...eyes, blink: .91 });
  assert.equal(guide.progress, 0);
  for (let t = 1300; t <= 2500; t += 50) feed(t, eyes);
  feed(2900, eyes);
  assert.equal(guide.progress, 0);
  for (let t = 2950; t <= 4150; t += 50) feed(t, eyes);
  feed(4200, null);
  assert.equal(guide.index, 0);
  assert.equal(guide.progress, 0);
  assert.ok(!readEyes(frame(0, { ...eyes, open: .05 })).eyes);
});

function simulate({ area = layout(), mirror = 1, ms = 650, enlarge = false } = {}) {
  const input = new GazeInput(calibrate({ area, mirror }), ms, enlarge);
  input.setLayout(area);
  const events = [];
  let t = 0;
  function look(point, duration, override = {}, signals = {}) {
    for (let elapsed = 0; elapsed < duration; elapsed += 40) {
      t += 40;
      const eyes = point && { ...sample(point, t, mirror), ...override };
      const f = frame(t, eyes);
      if (eyes) Object.assign(f.feats, signals);
      const id = input.update(f);
      if (id) events.push(id);
    }
  }
  function blink(point, closed = 120, gap = 160) {
    // Poziția citită în timpul clipirii este intenționat greșită.
    look(rest, closed, { blink: .92, open: .07 });
    look(point, gap);
  }
  function choose(point) {
    look(point, 680);
    blink(point);
    blink(point);
  }
  look(rest, 640);
  return { input, events, look, blink, choose, skip: () => { t += 500; } };
}

test('scrie toate literele pe ambele grile, cu zgomot și camera inversată, fără revenire la centru', () => {
  for (const portrait of [false, true]) {
    for (const ms of [400, 650, 900]) {
      const area = layout(portrait);
      const sim = simulate({ area, mirror: portrait ? -1 : 1, ms });
      for (const key of area.keys) sim.choose(key);
      assert.deepEqual(sim.events, area.keys.map(k => k.id));
      const editor = new Keyboard();
      for (const id of sim.events.slice(0, 31)) editor.apply({ action: 'letter', label: id });
      assert.equal(editor.text, 'A' + alphabet.slice(1).toLocaleLowerCase('ro'));
    }
  }
});

test('citirea liberă și o singură clipire nu selectează nimic', () => {
  const [a, b] = layout().keys;
  const sim = simulate();
  sim.look(a, 10000);
  assert.equal(sim.input.held, 'A');
  assert.equal(sim.input.progress, 0);
  sim.blink(a);
  assert.equal(sim.input.held, 'A');
  assert.equal(sim.input.progress, .5);
  sim.look(a, 2000);
  assert.equal(sim.input.progress, 0);
  sim.blink(a);
  sim.look(b, 6000);
  assert.equal(sim.input.held, b.id);
  assert.deepEqual(sim.events, []);
});

test('numai a doua redeschidere confirmă, o a treia clipire nu repetă litera', () => {
  const [a] = layout().keys;
  const sim = simulate();
  sim.look(a, 1200);
  sim.blink(a);
  sim.look(rest, 120, { blink: .95, open: .04 });
  assert.deepEqual(sim.events, []);
  sim.look(a, 40);
  assert.deepEqual(sim.events, ['A']);
  sim.blink(a);
  sim.look(a, 2600);
  assert.deepEqual(sim.events, ['A']);
  sim.choose(a);
  assert.deepEqual(sim.events, ['A', 'A']);
});

test('clipirile între litere, în trecere și fără o tastă evidențiată sunt ignorate', () => {
  const [a, b] = layout().keys;
  const sim = simulate();
  sim.choose({ x: (a.x + b.x) / 2, y: a.y });
  sim.choose(rest);
  sim.look(b, 80);
  sim.blink(b);
  sim.blink(b);
  assert.deepEqual(sim.events, []);
});

test('schimbarea țintei sau pierderea semnalului întrerupe perechea', () => {
  const area = layout();
  const [a, b] = area.keys;
  for (const interrupt of [
    sim => sim.look(null, 80), sim => { sim.skip(); sim.look(a, 40); }, sim => sim.input.reset(),
    sim => sim.look(a, 120, { yaw: .2 }), sim => sim.look(b, 200),
    sim => sim.look(rest, 160), sim => sim.input.setLayout(area),
    sim => sim.look(a, 40, {}, { bsR: null, earR: null }),
  ]) {
    const sim = simulate();
    sim.look(a, 800);
    sim.blink(a);
    interrupt(sim);
    assert.equal(sim.input.progress, 0);
    sim.look(a, 200);
    sim.blink(a);
    assert.deepEqual(sim.events, []);
    sim.look(a, 1000);
    sim.choose(a);
    assert.deepEqual(sim.events, ['A']);
  }
});

test('închiderea prelungită, un singur ochi și fluctuațiile pleoapelor nu confirmă', () => {
  const [a] = layout().keys;
  const sim = simulate();
  for (let i = 0; i < 2; i++) {
    sim.look(a, 400);
    sim.look(a, 120, { blink: .96, open: .07 }, { bsR: .04, earR: .3 });
  }
  assert.equal(sim.input.progress, 0);
  sim.look(a, 1200);
  sim.blink(a, 560);
  sim.blink(a);
  sim.look(a, 1200);
  sim.blink(a, 80, 40);
  sim.blink(a);
  assert.deepEqual(sim.events, []);
});

test('intervalul se măsoară între redeschidere și începutul celei de-a doua clipiri', () => {
  const [a] = layout().keys;
  for (const [ms, gap, expected] of [[400, 440, []], [650, 440, ['A']], [650, 760, []], [900, 760, ['A']]]) {
    const sim = simulate({ ms });
    sim.look(a, 600);
    sim.blink(a, 120, gap);
    sim.blink(a, 320);
    assert.deepEqual(sim.events, expected);
  }
});

test('clipiri rapide cu pleoapele în mișcare la 15, 24 și 30 de cadre pe secundă', () => {
  const area = layout(true);
  const [a] = area.keys;
  for (const fps of [15, 24, 30]) {
    const input = new GazeInput(calibrate({ area }));
    input.setLayout(area);
    let t = 0;
    const events = [];
    function feed(count, blink = .04, open = .3) {
      for (let i = 0; i < count; i++) {
        t += 1000 / fps;
        const eyes = { ...sample(blink > .3 ? rest : a, t), blink, open };
        const id = input.update(frame(t, eyes));
        if (id) events.push(id);
      }
    }
    feed(fps);
    for (let i = 0; i < 2; i++) {
      feed(1, .44, .17);
      feed(1, .85, .09);
      feed(4);
    }
    assert.deepEqual(events, ['A'], fps + ' fps');
  }
});

test('reluarea și ștergerea mesajului cer fiecare două clipiri noi', () => {
  for (const id of ['resume', 'clear']) {
    const sim = simulate({ ms: 400 });
    const area = layout(false, id === 'resume' ? 'paused' : 'confirm');
    const key = area.keys.find(k => k.id === id);
    sim.input.setLayout(area);
    sim.look(key, 3200);
    sim.blink(key);
    assert.deepEqual(sim.events, []);
    sim.blink(key);
    assert.deepEqual(sim.events, [id]);
  }
});

test('mărirea și alegerea literei mărite necesită perechi separate de clipiri', () => {
  const area = layout();
  const sim = simulate({ area, enlarge: true });
  const a = area.keys[9];
  sim.choose(a);
  assert.deepEqual(sim.events, [a.id]);
  const zoom = layout(false, 'zoom', a.id);
  sim.input.setLayout(zoom);
  sim.look(a, 1500);
  assert.equal(sim.events.length, 1);
  const next = zoom.keys[5];
  sim.choose(next);
  assert.deepEqual(sim.events, [a.id, next.id]);
  sim.input.setLayout(area);
  sim.look(next, 1800);
  assert.equal(sim.events.length, 2);
  sim.choose(area.keys[0]);
  assert.equal(sim.events[2], 'A');
});

function mobileCalibration(change, short = false, portrait = true) {
  const guide = new GazeCalibration(layout(portrait), short);
  for (let t = 0; t < 30000 && !guide.done; t += 40) {
    const point = guide.target;
    const gaze = sample(point, t);
    guide.update(frame(t, { ...gaze, ...change?.(guide, t, gaze) }));
  }
  assert.ok(guide.done);
  return guide;
}

test('o poziție deplasată a capului nu anulează celelalte opt puncte bune', () => {
  const guide = mobileCalibration(g => g.index === 4 ? { cx: .65 } : {});
  assert.ok(guide.result);
  assert.equal(guide.result.zoom, false);
  assert.ok(guide.result.errorPx < 10);
  assert.equal(guide.index, 14);
});

test('o singură țintă ratată se reverifică o dată, inclusiv la margini', () => {
  for (const index of [9, 10, 11, 12, 13]) {
    const guide = mobileCalibration((g, t) => g.index === index ?
      sample({ x: g.target.x < .5 ? .96 : .04, y: .5 }, t) : {});
    assert.equal(guide.index, 15);
    assert.equal(guide.retry, index);
    assert.equal(guide.targets[14], guide.targets[index]);
    assert.equal(guide.recordings.length, 14);
    assert.ok(guide.result.waitForRest);
  }
  const failed = mobileCalibration((g, t) => g.index === 9 || g.index === 14 ?
    sample({ x: .95, y: .5 }, t) : {});
  assert.equal(failed.index, 15);
  assert.equal(failed.result, null);
});

test('pe ecran mic, erorile mari la litere permit doar axele confirmate separat', () => {
  const both = mobileCalibration((g, t) => g.checking ?
    sample({ x: g.target.x, y: g.target.y - .13 }, t) : {});
  assert.equal(both.result, null);
  assert.equal(both.fallback.axes, 'xy');
  const vertical = mobileCalibration(() => ({ x: .025, lookX: 0 }));
  assert.equal(vertical.result, null);
  assert.equal(vertical.fallback.axes, 'y');
  const horizontal = mobileCalibration(() => ({ y: .026, lookY: 0 }));
  assert.equal(horizontal.result, null);
  assert.equal(horizontal.fallback.axes, 'x');
});

test('cele cinci puncte disting sus/jos sau stânga/dreapta, cu verificare independentă', () => {
  for (const portrait of [true, false]) {
    const guide = mobileCalibration(null, true, portrait);
    assert.equal(guide.index, 5);
    const axis = portrait ? 'y' : 'x';
    const model = guide.fallback;
    assert.equal(model.axes, axis);
    for (const v of [.25, .5, .75]) {
      const eyes = sample({ x: .5, y: .5, [axis]: v }, 40);
      assert.equal(model.predict(eyes)[axis], v);
      assert.ok(model.predict({ ...eyes, cx: .65 }).hint);
    }
    const reverse = mobileCalibration((g, t) => g.index === 2 ? sample(g.targets[1], t) : {}, true, portrait);
    assert.ok(!reverse.fallback && reverse.problem);
  }
});

test('un semnal constant sau numai mișcarea capului nu declanșează nici modul pe zone', () => {
  for (const short of [true, false]) {
    const guide = mobileCalibration(g => ({ ...sample(rest, 20),
      yaw: .1 * (g.target.x - .5), pitch: .31 + .08 * (g.target.y - .5) }), short);
    assert.equal(guide.result, null);
    assert.ok(!guide.fallback);
    assert.ok(guide.problem);
  }
});

test('fiecare grup cere o pereche nouă de clipiri, chiar în aceeași zonă', () => {
  const model = mobileCalibration(() => ({ x: .025, lookX: 0 })).fallback;
  const input = new GazeInput(model, 400);
  const editor = new Keyboard();
  let keys;
  const show = pair => {
    keys = zoneGrid(editor, model.axes, pair).keys;
    input.setLayout({ page: 'zones', keys });
  };
  show();
  const events = [];
  let t = 0;
  function look(y, frames, closed = false) {
    for (let i = 0; i < frames; i++) {
      t += 40;
      const eyes = sample({ x: .5, y }, t);
      const id = input.update(frame(t, closed ? { ...eyes, blink: .92, open: .07 } : eyes));
      if (id) {
        events.push(id);
        const key = keys.find(k => k.id === id);
        if (key.dirs.length > 1) show(key.dirs);
        else { editor.select(key.dirs[0]); show(); }
      }
    }
  }
  look(.16, 60);
  look(.16, 3, true);
  look(.16, 4);
  look(.16, 3, true);
  look(.16, 4);
  assert.deepEqual(events, []);
  look(.5, 15);
  for (let i = 1; i <= 4; i++) {
    look(.24, 100);
    look(.24, 3, true);
    look(.24, 4);
    assert.equal(events.length, i - 1);
    look(.24, 3, true);
    look(.24, 20);
    assert.equal(events.length, i);
  }
  assert.equal(editor.text, 'A');
});

test('fiecare literă, spațiul și ștergerea sunt accesibile prin două sau patru zone', () => {
  for (const axes of ['x', 'y', 'xy']) {
    const found = new Set();
    function find(path, pair, depth) {
      const editor = new Keyboard();
      for (const d of path) editor.select(d);
      assert.ok(depth <= (axes === 'xy' ? 3 : 6));
      for (const k of zoneGrid(editor, axes, pair).keys) {
        if (!k.dirs.length) continue;
        if (k.dirs.length === 2) { find(path, k.dirs, depth + 1); continue; }
        const { action, label } = k.items[0];
        if (['group', 'edit', 'trio', 'more'].includes(action)) find([...path, k.dirs[0]], null, depth + 1);
        else if (['letter', 'space', 'delete'].includes(action)) found.add(label);
      }
    }
    find([], null, 1);
    assert.deepEqual(found, new Set([...alphabet, 'Spațiu', 'Șterge']));
  }
});
