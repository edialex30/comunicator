import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS } from '../js/config.js';
import { SpellingBoard, PersonalMessageBoard, GROUPS, phraseList } from '../js/spelling.js';
import { trainMovement, MovementInput, headAnswerSettings, validHeadPair } from '../js/movements.js';

function choose(board, action, value) {
  const index = board.items.findIndex(i => i.action === action && (value === undefined || i.value === value));
  assert.notEqual(index, -1, action);
  while (board.index !== index) board.next();
  return board.choose();
}

test('fiecare literă românească se poate scrie cu două alegeri', () => {
  assert.equal(new Set(GROUPS.join('')).size, 31);
  const b = new SpellingBoard('', [], { ...DEFAULT_SETTINGS, letterMode: 'groups' });
  for (const c of 'POZIȚIE') {
    choose(b, 'group', GROUPS.find(g => g.includes(c)));
    choose(b, 'letter', c);
  }
  assert.equal(b.text, 'poziție');
});

test('implicit fiecare literă se alege direct, inclusiv după o sugestie', () => {
  const b = new SpellingBoard('', ['Poziție'], DEFAULT_SETTINGS);
  for (const c of 'POZIȚIE') {
    assert.equal(b.items.some(i => i.action === 'group'), false);
    assert.equal(b.items.filter(i => i.action === 'letter').length, 31);
    choose(b, 'letter', c);
  }
  assert.equal(b.text, 'poziție');
});

test('literele din continuări au prioritate opțională, inclusiv după un prefix cu diacritice', () => {
  const cfg = { ...DEFAULT_SETTINGS, groups: ['AȚR', 'RT'], dictionary: ['țară', 'țara'], predictions: 0 };
  const letters = (text, s) => new SpellingBoard(text, ['Țată'], s).items.filter(i => i.action === 'letter').map(i => i.value);
  assert.deepEqual(letters('ta', cfg), ['R', 'T', 'A', 'Ț']);
  assert.deepEqual(letters('ță', { ...cfg, prioritizeLetters: false }), ['A', 'Ț', 'R', 'T']);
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

test('mesajul personal începe doar la alegere și poate fi compus integral din litere', () => {
  const b = new PersonalMessageBoard('', [], DEFAULT_SETTINGS);
  for (const command of ['next', 'edit', 'speak', 'space', 'delete', 'starters']) {
    b.next();
    assert.equal(b.run(command), undefined);
    assert.equal(b.current.action, 'begin');
    assert.equal(b.text, '');
  }
  assert.equal(b.choose(), 'begin');
  for (const c of 'DUNĂRE') choose(b, 'letter', c);
  assert.equal(b.text, 'dunăre');
  choose(b, 'edit');
  assert.equal(choose(b, 'wait'), 'wait');
  assert.equal(b.current.label, 'Continui mesajul');
  assert.equal(b.run('speak'), undefined);
  assert.equal(b.choose(), 'begin');
  choose(b, 'edit');
  assert.equal(choose(b, 'speak'), 'speak');
  assert.equal(b.text, 'dunăre');
});

test('un început personal completează ciorna și poate fi retras dintr-o singură alegere', () => {
  const s = { ...DEFAULT_SETTINGS, sentenceStarters: ['Îmi place'] };
  const b = new PersonalMessageBoard('azi', [], s);
  b.choose();
  b.next(-1);
  assert.equal(b.current.action, 'starters');
  b.choose();
  assert.equal(b.choose(), 'append');
  assert.equal(b.text, 'azi Îmi place ');
  choose(b, 'edit');
  assert.equal(choose(b, 'undo'), 'undo');
  assert.equal(b.text, 'azi');
  choose(b, 'edit');
  assert.ok(!b.items.some(i => i.action === 'undo'));
  const plain = new PersonalMessageBoard('', [], { ...s, sentenceStarters: [], allowDelete: false });
  plain.choose();
  assert.ok(!plain.items.some(i => i.action === 'starters'));
  choose(plain, 'letter', 'A');
  choose(plain, 'edit');
  assert.ok(!plain.items.some(i => i.action === 'undo'));
});

test('punctuația personalizată poate urma o completare cu spațiu automat', () => {
  const b = new PersonalMessageBoard('Ce mai faci ', [], { ...DEFAULT_SETTINGS, personalSymbols: '?„?' });
  b.choose();
  choose(b, 'edit');
  choose(b, 'symbols');
  assert.deepEqual(b.items.map(i => i.label), ['?', '„', 'Înapoi']);
  choose(b, 'symbol', '?');
  assert.equal(b.text, 'Ce mai faci?');
  choose(b, 'edit');
  choose(b, 'undo');
  assert.equal(b.text, 'Ce mai faci ');
});

const samples = (key, value) => Array.from({ length: 15 }, () => ({ [key]: value }));
const headProfile = trainMovement('left', samples('nose', 0.06), samples('nose', -0.07));

test('progresul urmărește durata direcției alese și dispare dacă gestul se întrerupe', () => {
  const cfg = headAnswerSettings({ ...DEFAULT_SETTINGS, headLeftMs: 400, headRightMs: 200 });
  const input = new MovementInput(cfg, {
    left: { key: 'nose', base: 0, span: -.2 }, right: { key: 'nose', base: 0, span: .2 },
  });
  const frame = (t, nose) => input.update({ t, face: true, values: { nose } });
  frame(0, 0);
  frame(100, -.2);
  frame(300, -.2);
  assert.equal(input.progress, .5);
  assert.equal(frame(NaN, -.2), undefined);
  assert.equal(input.progress, 0);
  assert.equal(frame(600, -.2), undefined);
  frame(700, 0);
  frame(800, .2);
  frame(900, .2);
  assert.equal(input.progress, .5);
  assert.equal(frame(1000, .2), 'DA');
  assert.equal(input.progress, 0);
});

test('NU și DA folosesc laturile calibrate, separat de scriere, inclusiv cu semnul camerei inversat', () => {
  const cfg = headAnswerSettings({ ...DEFAULT_SETTINGS, headLeftMs: 200, headRightMs: 400 });
  for (const sign of [-1, 1]) {
    const pair = { left: trainMovement('left', samples('nose', 0), samples('nose', .12 * sign)),
      right: trainMovement('right', samples('nose', 0), samples('nose', -.16 * sign)) };
    assert.ok(validHeadPair(pair));
    assert.equal(validHeadPair({ left: pair.left, right: pair.left }), false);
    assert.equal(validHeadPair({ left: pair.left }), false);
    const input = new MovementInput(cfg, pair);
    let t = 0;
    const send = (nose, n) => Array.from({ length: n }, () => input.update({ face: true, t: t += 100, values: { nose } })).filter(Boolean);
    assert.deepEqual(send(.12 * sign, 10), []);
    assert.deepEqual(send(0, 15), []);
    assert.deepEqual(send(.12 * sign, 12), ['NU']);
    input.reset();
    assert.deepEqual(send(-.16 * sign, 8), []);
    send(0, 3);
    send(-.16 * sign, 2);
    input.update({ face: false, t: t += 100 });
    assert.deepEqual(send(-.16 * sign, 6), []);
    send(0, 3);
    assert.deepEqual(send(-.16 * sign, 12), ['DA']);
  }
});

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
