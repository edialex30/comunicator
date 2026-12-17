import test from 'node:test';
import assert from 'node:assert/strict';
import { Keyboard, DIRECTIONS } from '../js/keyboard.js';
import { directionInput, validPoses } from '../js/camera.js';
import { GuidedMovementCalibration } from '../js/movements.js';
import { Pipeline } from '../js/detection/pipeline.js';

const arrows = { '↑': 'up', '←': 'left', '→': 'right', '↓': 'down' };
function type(board, path) {
  for (const arrow of path) board.select(arrows[arrow]);
  return board.text;
}

test('toate cele 31 de litere au un singur traseu, cu două sau trei alegeri', () => {
  const alphabet = 'AĂÂBCDEFGHIÎJKLMNOPQRSȘTȚUVWXYZ';
  assert.deepEqual(DIRECTIONS, Object.values(arrows));
  const paths = new Map();
  const root = new Keyboard();
  assert.equal(root.items.map(item => item.label).join(''), alphabet);
  for (const [i, a] of DIRECTIONS.entries()) {
    const group = root.items[i];
    for (const b of DIRECTIONS) {
      const first = new Keyboard();
      first.select(a);
      first.select(b);
      for (const c of first.atHome ? [null] : DIRECTIONS) {
        const board = new Keyboard();
        const path = c ? [a, b, c] : [a, b];
        let action;
        for (const direction of path) action = board.select(direction);
        if (action !== 'letter') continue;
        assert.ok(board.atHome);
        assert.equal(board.text.length, 1);
        assert.ok(group.label.includes(board.text));
        assert.equal(paths.has(board.text), false);
        assert.equal(path.length, group.direct?.includes(board.text) ? 2 : 3);
        paths.set(board.text, path);
      }
    }
  }
  assert.equal(paths.size, 31);
  const board = new Keyboard();
  for (const char of alphabet) {
    for (const dir of paths.get(char)) board.select(dir);
  }
  assert.equal(board.text, 'A' + alphabet.slice(1).toLocaleLowerCase('ro'));
});

test('scurtăturile A E I R T rămân fixe indiferent de text', () => {
  const board = new Keyboard();
  const layout = structuredClone(board.items);
  for (const [path, letter] of [['↑↑','A'], ['↑↓','e'], ['←↑','i'], ['→↑','r'], ['→↓','t']]) {
    const before = board.text;
    assert.equal(type(board, path), before + letter);
    assert.deepEqual(board.items, layout);
  }
  assert.equal(type(board, '↓←'), 'Aeir');
  assert.equal(type(board, '↓↑→↓↑↑→↓↑↑'), 'Aeir tata');
});

test('nicio alegere de literă nu completează cuvinte sau spații, chiar la o ciornă veche', () => {
  for (const text of ['', 'Vreau ', 'Vreau să ascult mu', 'Îți ', 'Nume propriu']) {
    const board = new Keyboard(text);
    assert.equal(type(board, '↑↓'), text + (text ? 'e' : 'E'));
    assert.equal(type(board, '↓←'), text);
    assert.equal(type(board, '→→←'), text + (text ? 'ș' : 'Ș'));
  }
});

test('primele trei litere ale oricărui trio se aleg la stânga, sus și dreapta', () => {
  for (const a of DIRECTIONS) {
    const group = new Keyboard();
    group.select(a);
    for (const [i, item] of group.items.entries()) {
      if (item.action !== 'trio') continue;
      const board = new Keyboard();
      board.select(a);
      board.select(DIRECTIONS[i]);
      assert.equal([1, 0, 2].map(n => board.items[n].label).join(''), item.label);
      assert.equal(board.select('down'), 'home');
      assert.equal(board.text, '');
    }
  }
});

test('litere rare, diacritice, spațiu, semne și început de propoziție', () => {
  const board = new Keyboard();
  assert.equal(type(board, '↓↓↑↑↑→↑'), 'Zar');
  assert.equal(type(board, '↓↑↓↑'), 'Zar ');
  assert.equal(type(board, '↓↓→↑←'), 'Zar. ');
  assert.equal(type(board, '→→←'), 'Zar. Ș');
  assert.equal(type(board, '→→↑'), 'Zar. Șț');
  assert.equal(type(board, '↓←'), 'Zar. Ș');
  assert.equal(type(board, '↓↓←↓→→'), 'Zar. Șyx');
});

test('se poate reveni din toate grupurile, confirma și recupera un mesaj întreg', () => {
  const board = new Keyboard('Test');
  for (const group of DIRECTIONS) {
    board.select(group);
    assert.equal(type(board, '→↓'), 'Test');
    assert.ok(board.atHome);
  }
  assert.equal(type(board, '↓↓→→←↑'), 'Test');
  assert.equal(type(board, '↓↓→→←→'), '');
  assert.equal(type(board, '↓←'), 'Test');
  assert.equal(type(board, '↓↓→→→←→↓↓'), 'Test');
  assert.equal(board.title, 'Pauză');
  board.select('up');
  assert.ok(board.atHome);
});

const center = { nose: 0, iris: 0, bs: .04 };
const pose = { left: { nose: -.12 }, right: { nose: .14 }, up: { iris: .09 }, down: { iris: -.08 } };
function calibration() {
  const cal = new GuidedMovementCalibration(['left','right','up','down']);
  let t = 0;
  for (const [id, ms] of [['center',3000],['left',900],['right',900],['up',900],['down',900]]) {
    assert.equal(cal.step, id);
    for (let d=0; d<=ms; d+=50) cal.update({ t: t+=50, face: true, values: { ...center, ...pose[id] } });
  }
  assert.equal(cal.step, 'done');
  return cal.pair;
}

test('calibrarea salvabilă cere două laturi diferite și ambele direcții verticale', () => {
  const poses = calibration();
  assert.ok(validPoses(poses));
  assert.ok(!validPoses({ ...poses, down: null }));
  assert.ok(!validPoses({ ...poses, down: poses.up }));
  assert.ok(!validPoses({ ...poses, right: poses.left }));
  assert.ok(!validPoses({ ...poses, up: { ...poses.up, span: Infinity } }));
});

function simulation(ms = 650) {
  const input = directionInput(calibration(), ms);
  const board = new Keyboard();
  const events = [];
  let time = 0;
  function send(values = {}, duration = 100) {
    for (let d=0; d<=duration; d+=50) {
      const sample = { ...center, ...values };
      const feats = { bsL: sample.bs, bsR: sample.bs };
      const dir = input.update({ t: time+=50, face: !!values, values: sample, feats });
      if (dir) { events.push(dir); board.select(dir); }
    }
  }
  function blink(dir) {
    send({ ...pose.down, bs: .94 });
    send(pose[dir]);
  }
  return { input, events, board, send, blink, gap: () => { time+=500; } };
}

test('fiecare direcție se confirmă doar prin două clipiri, la toate intervalele', () => {
  for (const ms of [400, 650, 900]) {
    const sim = simulation(ms);
    sim.send(pose.left, 2000);
    sim.blink('left');
    sim.blink('left');
    sim.send();
    sim.send(pose.left, 4000);
    sim.send();
    assert.equal(sim.events.length, 0);
    for (const dir of ['right','down','up','up','right','down','up','up']) {
      sim.send(pose[dir], ms+850);
      const count = sim.events.length;
      assert.equal(sim.input.held, dir);
      sim.blink(dir);
      assert.equal(sim.events.length, count);
      sim.blink(dir);
      sim.send(pose[dir], 750);
      assert.equal(sim.events.length, count + 1);
      sim.send({}, 400);
    }
    assert.equal(sim.events.length, 8);
    assert.equal(sim.board.text, 'Tata');
  }
});

test('diagonalele, clipirea, repausul insuficient și întreruperile nu introduc text', () => {
  for (const interrupt of [
    s => s.send(null), s => s.send({ iris: NaN }), s => s.input.reset(), s => s.gap(),
    s => s.send({ ...pose.up, ...pose.left }, 1000), s => s.send({ bs: .95, ...pose.down }, 1500),
    s => s.send(pose.right, 800),
  ]) {
    const sim = simulation();
    sim.send();
    sim.send(pose.up, 300);
    sim.blink('up');
    interrupt(sim);
    sim.blink('up');
    sim.send(pose.up, 1000);
    assert.deepEqual(sim.events, []);
    sim.send();
    sim.send(pose.down, 400);
    sim.blink('down');
    sim.blink('down');
    sim.send({}, 0);
    sim.send(pose.down, 1000);
    sim.blink('down');
    sim.blink('down');
    assert.deepEqual(sim.events, ['down']);
  }
});

test('traseul camerei transmite pozițiile ochilor și capului la tastatură', () => {
  const sim = simulation();
  const pipeline = Object.create(Pipeline.prototype);
  pipeline._fpsT0 = 0;
  pipeline._fpsCount = 0;
  pipeline.listeners = new Map();
  pipeline.on('frame', f => {
    const dir = sim.input.update(f);
    if (dir) sim.board.select(dir);
  });
  let t = 0;
  for (const values of [center, pose.up, center, pose.left, center, pose.left, center, pose.right, center, pose.up]) {
    const { nose, iris } = { ...center, ...values };
    for (let i=0; i<24; i++) {
      const blink = values !== center && [14, 15, 20, 21].includes(i) ? .9 : 0;
      pipeline._handle(t+=50, true, { nose, irisL: iris, irisR: iris, bsL: blink, bsR: blink });
    }
  }
  assert.equal(sim.board.text, 'Ăr');
});
