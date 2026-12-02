import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS } from '../js/config.js';
import { SpellingBoard, GROUPS, phraseList } from '../js/spelling.js';
import { trainMovement, MovementInput } from '../js/movements.js';

function choose(board, action, value) {
  const index = board.items.findIndex(i => i.action === action && (value === undefined || i.value === value));
  assert.notEqual(index, -1, action);
  while (board.index !== index) board.next();
  return board.choose();
}

test('fiecare literă românească se poate scrie cu două alegeri', () => {
  assert.equal(new Set(GROUPS.join('')).size, 31);
  const b = new SpellingBoard('', [], DEFAULT_SETTINGS);
  for (const c of 'POZIȚIE') {
    choose(b, 'group', GROUPS.find(g => g.includes(c)));
    choose(b, 'letter', c);
  }
  assert.equal(b.text, 'poziție');
});

test('expresiile personale completează prefixul și păstrează restul mesajului', () => {
  const phrases = phraseList(['  Schimbă poziția  ', 'schimbă poziția', '', 'Da']);
  const b = new SpellingBoard('te rog sch', phrases, DEFAULT_SETTINGS);
  assert.deepEqual(phrases, ['Schimbă poziția', 'Da']);
  assert.equal(b.current.value, phrases[0]);
  b.choose();
  assert.equal(b.text, 'te rog Schimbă poziția ');
  choose(b, 'edit');
  choose(b, 'delete');
  assert.equal(b.text, 'te rog Schimbă poziția');
  choose(b, 'edit');
  choose(b, 'new');
  b.choose();
  assert.equal(b.text, 'te rog Schimbă poziția');
});

test('ordinea, simbolurile, dicționarul și comenzile personalizate ajung pe tastatură', () => {
  const s = { ...DEFAULT_SETTINGS, groups: ['Ț1!'], dictionary: ['țelină'], autoSpace: false,
    allowSpeak: false, allowDelete: false, allowClear: false, sectionOrder: ['phrases', 'predictions', 'letters', 'space', 'edit'] };
  const b = new SpellingBoard('ț', ['Mai târziu'], s);
  assert.equal(b.current.action, 'phrases');
  assert.ok(!b.items.some(i => i.action === 'edit'));
  choose(b, 'complete', 'țelină');
  assert.equal(b.text, 'țelină');
  choose(b, 'group', 'Ț1!');
  choose(b, 'letter', '!');
  assert.equal(b.text, 'țelină!');
});

test('toate expresiile rămân accesibile pe mai multe pagini', () => {
  const b = new SpellingBoard('', Array.from({ length: 14 }, (_, i) => 'Expresia ' + i), DEFAULT_SETTINGS);
  choose(b, 'phrases', 0);
  choose(b, 'phrases', 5);
  choose(b, 'phrases', 10);
  choose(b, 'append', 'Expresia 13');
  assert.equal(b.text, 'Expresia 13 ');
});

const samples = (key, value) => Array.from({ length: 15 }, () => ({ [key]: value }));
const headProfile = trainMovement('left', samples('nose', 0.06), samples('nose', -0.07));

test('calibrarea capului învață direcția, cea a privirii respinge zgomotul și lipsa datelor', () => {
  assert.ok(headProfile.span < 0);
  assert.equal(trainMovement('down', samples('iris', 0), samples('iris', 0.08)), null);
  assert.equal(trainMovement('down', samples('iris', 0), samples('iris', -0.001)), null);
  assert.equal(trainMovement('down', [], []), null);
  assert.ok(trainMovement('down', samples('iris', 0), samples('iris', -0.08)));
});

test('gest ținut: exact o comandă, cu revenire la repaus după pierderea feței', () => {
  const cfg = { ...DEFAULT_SETTINGS, bindings: { up: 'off', down: 'off', left: 'choose', right: 'off', blink: 'off' },
    holdMs: { left: 250 } };
  const detector = new MovementInput(cfg, { left: headProfile });
  let t = 0;
  const frame = (nose, face = true) => detector.update({ t: t += 100, face, values: { nose } });
  const hold = () => Array.from({ length: 8 }, () => frame(-0.07)).filter(Boolean);
  assert.deepEqual(hold(), []);
  frame(0.06);
  assert.deepEqual(hold(), ['choose']);
  assert.deepEqual(hold(), []);
  frame(0.06);
  frame(-0.07);
  frame(0, false);
  assert.deepEqual(hold(), []);
  frame(0.06);
  assert.deepEqual(hold(), ['choose']);
  frame(0.06);
  frame(-0.07);
  t += 500;
  assert.deepEqual(hold(), []);
});
