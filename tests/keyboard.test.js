import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Keyboard, Predictor, DIRECTIONS } from '../js/keyboard.js';
import { directionInput, validPoses } from '../js/camera.js';
import { GuidedMovementCalibration } from '../js/movements.js';
import { Pipeline } from '../js/detection/pipeline.js';

const words = readFileSync(new URL('../vendor/ro/words.txt', import.meta.url), 'utf8').trim().split(/\s+/u);
const index = new Predictor(words);
const arrows = { '↑': 'up', '←': 'left', '→': 'right', '↓': 'down' };
function type(board, path) {
  for (const arrow of path) board.select(arrows[arrow]);
  return board.text;
}

test('doar patru direcții, fiecare din cele 31 de litere are exact un drum de trei alegeri', () => {
  const alphabet = 'AĂÂBCDEFGHIÎJKLMNOPQRSȘTȚUVWXYZ';
  assert.deepEqual(DIRECTIONS, Object.values(arrows));
  const letters = new Map();
  for (const a of DIRECTIONS) for (const b of DIRECTIONS) for (const c of DIRECTIONS) {
    const board = new Keyboard('', index);
    board.select(a);
    board.select(b);
    if (board.atHome) continue;
    if (board.select(c) === 'letter') {
      assert.ok(board.atHome);
      assert.equal(letters.has(board.text), false);
      letters.set(board.text, [a,b,c]);
    }
  }
  assert.equal(letters.size, 31);
  const board = new Keyboard('', index);
  for (const letter of alphabet) {
    for (const direction of letters.get(letter)) board.select(direction);
  }
  assert.equal(board.text, 'A' + alphabet.slice(1).toLocaleLowerCase('ro'));
});

test('completările sunt vizibile înainte de alegere și acceptate doar explicit', () => {
  for (const predictor of [index, new Predictor()]) {
    const board = new Keyboard('', predictor);
    for (const [dir, preview] of [['right','Vreau'],['right','să ascult'],['left','muzică']]) {
      const before = board.text;
      assert.equal(board.items[DIRECTIONS.indexOf(dir)].hint, preview);
      board.select(dir);
      assert.equal(board.text, before);
      assert.equal(board.items[0].label, preview);
      assert.equal(board.select('up'), 'word');
    }
    assert.equal(board.text, 'Vreau să ascult muzică ');
    assert.equal(type(board, '↓←'), 'Vreau să ascult ');
    assert.equal(type(board, '↓←'), 'Vreau ');
    assert.equal(type(board, '↑↑'), 'Vreau apă ');
  }
  assert.equal(type(new Keyboard(), '↑↑←↑↑↑↑↑'), 'Am nevoie de ajutor ');
});

test('predicții românești cu diacritice, prefix păstrat și anulare într-un pas', () => {
  assert.equal(new Set(words).size, 20000);
  const board = new Keyboard('Îți ', index);
  assert.equal(type(board, '←↑'), 'Îți mulțumesc ');
  const began = new Keyboard('Vreau să ascult mu', index);
  // Z se află în zona de editare și se poate scrie exact.
  assert.equal(type(began, '↓↓↑'), 'Vreau să ascult muz');
  assert.equal(type(began, '←↑'), 'Vreau să ascult muzică ');
  assert.equal(type(began, '↓←'), 'Vreau să ascult muz');
  const unknown = new Keyboard('Xq', new Predictor());
  assert.equal(type(unknown, '↑↑'), 'Xq');
  assert.ok(unknown.atHome);
});

test('un cuvânt fără predicții, semne, spațiu și început de propoziție', () => {
  const board = new Keyboard();
  assert.equal(type(board, '↓↓↑↑←↑→←→'), 'Zar');
  assert.equal(type(board, '↓↑↓↑'), 'Zar ');
  assert.equal(type(board, '↓↓←↑'), 'Zar. ');
  assert.equal(type(board, '→→←'), 'Zar. Ș');
  assert.equal(type(board, '→↓↑'), 'Zar. Șț');
  assert.equal(type(board, '↓←'), 'Zar. Ș');
});

test('se poate reveni din toate grupurile, confirma și recupera un mesaj întreg', () => {
  const board = new Keyboard('Test', index);
  for (const group of DIRECTIONS) {
    board.select(group);
    assert.equal(type(board, '↓↓'), 'Test');
    assert.ok(board.atHome);
  }
  assert.equal(type(board, '↓↓→←↑'), 'Test');
  assert.equal(type(board, '↓↓→←→'), '');
  assert.equal(type(board, '↓←'), 'Test');
  assert.equal(type(board, '↓↓→→←→↓↓'), 'Test');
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

function simulation(ms = 400) {
  const input = directionInput(calibration(), ms);
  const board = new Keyboard('', index);
  const events = [];
  let time = 0;
  function send(values = {}, duration = 100) {
    for (let d=0; d<=duration; d+=50) {
      const dir = input.update({ t: time+=50, face: !!values, values: { ...center, ...values } });
      if (dir) { events.push(dir); board.select(dir); }
    }
  }
  return { input, events, board, send, gap: () => { time+=500; } };
}

test('o singură selecție pe mișcare, inclusiv la menținere, pe toate duratele', () => {
  for (const ms of [250, 400, 650, 900]) {
    const sim = simulation(ms);
    sim.send(pose.left, 2000);
    sim.send();
    sim.send(pose.left, ms-50);
    sim.send();
    assert.equal(sim.events.length, 0);
    for (const dir of ['right','up','right','up','left','up']) {
      sim.send(pose[dir], ms+850);
      sim.send();
    }
    assert.equal(sim.events.length, 6);
    assert.equal(sim.board.text, 'Vreau să ascult muzică ');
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
    interrupt(sim);
    sim.send(pose.up, 1000);
    assert.deepEqual(sim.events, []);
    sim.send();
    sim.send(pose.down, 400);
    sim.send({}, 0);
    sim.send(pose.down, 1000);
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
  for (const values of [center, pose.right, center, pose.up, center, pose.up, center, pose.up]) {
    const { nose, iris } = { ...center, ...values };
    for(let i=0; i<12; i++) pipeline._handle(t+=50, true, { nose, irisL: iris, irisR: iris, bsL: 0, bsR: 0 });
  }
  assert.equal(sim.board.text, 'Vreau apă ');
});
