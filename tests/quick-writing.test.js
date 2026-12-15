import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_SETTINGS } from '../js/config.js';
import { SIM_POSES } from '../js/detection/simulator.js';
import { DEFAULT_PHRASES } from '../js/spelling.js';
import { DIRECTIONS, DirectionInput, encode, LETTERS, QuickBoard, shortcut, WordIndex } from '../js/quick-writing.js';

const words = readFileSync(new URL('../vendor/ro/words.txt', import.meta.url), 'utf8').trim().split(/\s+/u);
const index = new WordIndex(DEFAULT_SETTINGS, DEFAULT_PHRASES, words);
const keyboard = (text = '') => new QuickBoard(text, index, DEFAULT_SETTINGS.personalSymbols);

function simulation(settings = DEFAULT_SETTINGS) {
  const input = new DirectionInput(settings, SIM_POSES);
  const board = keyboard();
  const events = [];
  let t = 0;
  const center = { nose: 0, bsUp: 0.06, bsDown: 0.06 };
  const frame = (values = center, dt = 50) => {
    const event = input.update({ t: t += dt, face: !!values, values: { ...center, ...values } });
    if (event) {
      events.push(event);
      board.act(event.direction, event.long);
    }
  };
  const hold = (id, ms) => {
    const { key, base, span } = SIM_POSES[id];
    for (let d = 0; d <= ms; d += 50) frame({ [key]: base + span });
  };
  const gesture = (id, ms = settings.quickMs) => { hold(id, ms); frame(); };
  frame();
  return { input, events, board, frame, hold, gesture };
}

test('lista din prototipul anterior rămâne pentru comparații și nu se instalează cu tastatura', () => {
  assert.equal(words.length, 20000);
  assert.equal(new Set(words).size, words.length);
  assert.ok(words.every(word => encode(word).length === word.length));
  assert.doesNotMatch(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), /vendor\/ro\/words.txt/);
});

test('două direcții scurte și una lungă compun o expresie, fără clipit sau rostire automată', () => {
  for (const [second, phrase] of [['up', 'Vreau apă'], ['left', 'Te iubesc']]) {
    const { board, gesture, events } = simulation();
    gesture('down');
    gesture(second);
    assert.equal(board.matches[0], phrase);
    assert.equal(board.text, '');
    gesture('up', 2000);
    assert.equal(events.length, 3);
    assert.equal(board.text, phrase + ' ');
    assert.equal(board.code, '');
    gesture('down', 1200);
    assert.equal(board.screen, 'menu');
    assert.equal(board.act('up'), 'speak');
  }
});

test('apă se poate scrie din gesturile grupurilor, iar corectarea retrage cuvântul dintr-o dată', () => {
  const { board, gesture } = simulation();
  for (const id of ['up', 'right', 'up']) gesture(id);
  assert.equal(board.matches[0], 'apă');
  gesture('up', 1100);
  assert.equal(board.text, 'apă ');
  gesture('left', 1100);
  assert.equal(board.text, '');
});

test('gestul scurt se emite la revenire, cel lung o singură dată, inclusiv cu timpi personalizați', () => {
  const { input, events, hold, gesture, frame } = simulation({ ...DEFAULT_SETTINGS, quickMs: 250 });
  gesture('left', 200);
  assert.deepEqual(events, []);
  hold('up', 250);
  assert.equal(input.pending, 'up');
  assert.deepEqual(events, []);
  frame();
  hold('right', 950);
  hold('right', 3000);
  frame();
  assert.deepEqual(events, [{ direction: 'up', long: false }, { direction: 'right', long: true }]);
});

test('fața pierdută, cadrele invalide, pauzele și gesturile simultane anulează inclusiv gestul pregătit', () => {
  for (const interrupt of [
    ({ frame }) => frame(null), ({ frame }) => frame({ bsDown: NaN }), ({ frame }) => frame(undefined, 450),
    ({ frame }) => frame(undefined, 0), ({ frame }) => frame({ nose: 0.2, bsUp: 0.56 }),
    ({ input }) => input.reset(),
  ]) {
    const sim = simulation();
    sim.hold('up', 500);
    interrupt(sim);
    sim.frame();
    assert.deepEqual(sim.events, []);
    sim.gesture('left');
    assert.deepEqual(sim.events, [{ direction: 'left', long: false }]);
  }
});

test('gesturi anulate la redeschiderea ecranului și revenire obligatorie la mijloc', () => {
  const { input, events, gesture } = simulation();
  input.reset();
  gesture('up', 2000);
  assert.deepEqual(events, []);
  gesture('down');
  assert.equal(events.length, 1);
});

test('toate literele alfabetului românesc pot fi scrise exact cu trei gesturi', () => {
  const b = keyboard();
  b.act('down', true);
  b.act('left');
  const alphabet = LETTERS.join('');
  assert.equal(new Set(alphabet).size, 31);
  for (const letter of alphabet) {
    const group = LETTERS.findIndex(g => g.includes(letter));
    const i = LETTERS[group].indexOf(letter);
    b.act(DIRECTIONS[group]);
    b.act(DIRECTIONS[Math.floor(i / 3)]);
    b.act(DIRECTIONS[i % 3]);
    assert.equal(b.screen, 'keyboard');
  }
  assert.equal(b.text, alphabet.toLocaleLowerCase('ro'));
  b.act('up', true);
  b.act('right', true);
  b.act('up');
  b.act('up');
  assert.equal(b.text, alphabet.toLocaleLowerCase('ro') + '.');
  b.act('down', true);
  b.act('left');
  assert.equal(b.literal, false);
});

test('poți ieși din variante, modifica o direcție sau alege alt cuvânt fără a modifica mesajul dinainte', () => {
  const b = keyboard('Eu ');
  b.act('down');
  b.act('right');
  b.act('left', true);
  b.act('left');
  const alternative = b.matches[1];
  b.act('right', true);
  b.act('right');
  b.act('down');
  assert.equal(b.text, 'Eu ');
  assert.equal(b.code, encode('te'));
  b.act('right', true);
  b.act('up');
  assert.equal(b.text, 'Eu ' + alternative + ' ');
  b.act('left', true);
  assert.equal(b.text, 'Eu ');
});

test('expresiile personale au prioritate chiar dacă dicționarul mare lipsește', () => {
  assert.equal(shortcut('„Mi-e dor de tine!”'), encode('MDDT'));
  assert.equal(shortcut('Mai stai puțin cu mine'), encode('MSPCM'));
  assert.equal(shortcut('Salut'), '');
  const local = new WordIndex(DEFAULT_SETTINGS, ['Vine Ana', 'Vreau aer'], []);
  assert.deepEqual(local.matches(encode('va')).slice(0, 3), ['Vine Ana', 'Vreau aer', 'Vreau apă']);
  const hidden = new WordIndex({ ...DEFAULT_SETTINGS, showPhrases: false }, ['Vine Ana'], []);
  assert.equal(hidden.matches(encode('va')).includes('Vine Ana'), false);
  assert.equal(local.matches(encode('apă'))[0], 'apă');
});

test('o secvență necunoscută nu inserează o presupunere și oferă modul Litere', () => {
  const b = keyboard('Mesaj ');
  for (let n = 0; n < 21; n++) b.act('right');
  assert.equal(b.matches.length, 0);
  b.act('up', true);
  assert.equal(b.literal, true);
  assert.equal(b.text, 'Mesaj ');
});

test('odihna ignoră mișcările scurte, iar ștergerea mesajului se confirmă și poate fi anulată', () => {
  const b = keyboard('Salut');
  function tools() { b.act('down', true); b.act('right'); }
  tools();
  b.act('right');
  for (const direction of DIRECTIONS) b.act(direction);
  b.act('down', true);
  assert.equal(b.screen, 'rest');
  b.act('up', true);
  tools();
  b.act('left');
  b.act('up');
  assert.equal(b.text, 'Salut');
  tools();
  b.act('left');
  b.act('right');
  assert.equal(b.text, '');
  b.act('left', true);
  assert.equal(b.text, 'Salut');
});
