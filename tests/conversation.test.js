import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS } from '../js/config.js';
import { QUESTIONS, questionReplies, ReplyInput, ideaMatches } from '../js/conversation.js';
import { SpellingBoard } from '../js/spelling.js';
import { beginMeasure, finishMeasure, reviseMeasure } from '../js/screens/measurements.js';

test('replici locale din întrebarea exactă, alternative noi, cuvinte asociate, întrebări necunoscute', () => {
  const entry = { question: 'Ce vrei?', keywords: 'vacanța, mare', replies: ['La mare', 'La munte'] };
  assert.deepEqual(questionReplies('Ce vrei?', [entry]), entry.replies);
  assert.deepEqual(questionReplies('Cum ți se pare vacanta?', [entry]), entry.replies);
  assert.deepEqual(questionReplies('Preferi jazz sau rock?', QUESTIONS).slice(0, 2), ['Jazz.', 'Rock.']);
  assert.deepEqual(questionReplies('Vrei să rămân?', []).slice(0, 2), ['Da.', 'Nu.']);
  assert.ok(questionReplies('Ce îți amintești?', []).includes('Poți repeta întrebarea?'));
});

test('inițialele completează numai porțiunea în curs și rămân editabile', () => {
  const phrases = ['Mai stai puțin cu mine.', 'Mă simt pregătit.', 'Îți mulțumesc'];
  assert.deepEqual(ideaMatches('msp', phrases), [phrases[1], phrases[0]]);
  assert.deepEqual(ideaMatches('im', phrases), [phrases[2]]);
  const board = new SpellingBoard('Acum msp', [], DEFAULT_SETTINGS, prefix => ideaMatches(prefix, phrases));
  assert.equal(board.current.value, phrases[1]);
  board.choose();
  assert.equal(board.text, 'Acum Mă simt pregătit. ');
  board.run('delete');
  assert.equal(board.text, 'Acum Mă simt pregătit.');
});

test('alegerea scurtă așteaptă centrul, comanda lungă se emite o singură dată, pierderea feței anulează', () => {
  const pair = { left: { key: 'nose', base: 0, span: -.2 }, right: { key: 'nose', base: 0, span: .2 } };
  const input = new ReplyInput({ ...DEFAULT_SETTINGS, headLeftMs: 200, headRightMs: 200, replyExtraMs: 400 }, pair);
  let t = 0;
  const run = (nose, count, face = true) => Array.from({ length: count }, () =>
    input.update({ t: t += 50, face, values: { nose } })).filter(Boolean);
  run(0, 2);
  assert.deepEqual(run(-.2, 6), []);
  assert.deepEqual(run(0, 3), ['left']);
  assert.deepEqual(run(.2, 40), ['write']);
  assert.deepEqual(run(0, 3), []);
  assert.deepEqual(run(-.2, 40), ['more']);
  run(0, 2); run(.2, 6); run(0, 1, false);
  assert.deepEqual(run(0, 4), []);
  run(-.2, 6); t += 700;
  assert.deepEqual(run(0, 4), []);
  run(.2, 6);
  assert.equal(input.update({ t: NaN, face: true, values: { nose: .2 } }), undefined);
  assert.deepEqual(run(0, 4), []);
});

test('cronometrarea exclude simularea, repetările și textul, o corectare înlocuiește proba', () => {
  const data = new Map();
  globalThis.localStorage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
  const app = { settings: { measureCommunication: true }, simMode: false };
  assert.equal(beginMeasure({ ...app, simMode: true }, 'idea'), null);
  assert.equal(beginMeasure({ settings: {} }, 'reply'), null);
  const sample = beginMeasure(app, 'reply');
  sample.start -= 5000;
  const rows = () => JSON.parse(data.get('comunicator.communicationMeasures'));
  finishMeasure(sample, 'Acum e bine.');
  finishMeasure(sample, 'Acum e bine.');
  assert.equal(rows().length, 1);
  assert.equal(rows()[0].words, 3);
  assert.ok(rows()[0].ms >= 5000);
  assert.ok(!JSON.stringify(rows()).includes('bine'));
  reviseMeasure(sample);
  assert.equal(rows().length, 0);
  finishMeasure(sample, 'Mulțumesc!');
  assert.equal(rows()[0].words, 1);
  delete globalThis.localStorage;
});
