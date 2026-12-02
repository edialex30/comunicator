import test from 'node:test';
import assert from 'node:assert/strict';
import { PhraseBoard } from '../js/screens/phrase-board.js';

test('patru expresii, două alegeri, apoi repetare sau revenire doar cu capul', () => {
  const phrases = ['Mai stai cu mine', 'Schimbă perna', 'Mulțumesc', 'Vreau o pauză'];
  for (const [i, phrase] of phrases.entries()) {
    const board = new PhraseBoard(phrases, 6);
    assert.equal(board.choose(i < 2 ? 'left' : 'right'), undefined);
    assert.equal(board.choose(i % 2 ? 'right' : 'left'), phrase);
    assert.equal(board.choose('right'), phrase);
    assert.equal(board.choose('left'), undefined);
    assert.deepEqual(board.choices.map(c => c.label), phrases);
  }
});

test('toate expresiile și prima pagină se pot atinge indiferent de mărimea paginii', () => {
  const phrases = ['Alte expresii', 'Repetă', ...Array.from({ length: 19 }, (_, i) => 'Expresia ' + i)];
  for (const size of [2, 5, 6, 8]) {
    const board = new PhraseBoard(phrases, size);
    const seen = [];
    do {
      seen.push(...board.choices.filter(c => c.action === 'say').map(c => c.label));
      const page = board.choices.find(c => c.action === 'page');
      while (board.choices.includes(page)) board.choose(board.columns()[0].includes(page) ? 'left' : 'right');
      if (!page.start) break;
    } while (seen.length <= phrases.length);
    assert.deepEqual(seen, phrases);
    assert.equal(board.choices[0].label, phrases[0]);
  }
});

test('o listă goală sau o coloană goală nu produce o rostire', () => {
  const empty = new PhraseBoard([], 6);
  assert.equal(empty.choose('left'), undefined);
  const single = new PhraseBoard(['Mai stai'], 6);
  assert.equal(single.choose('right'), undefined);
  assert.equal(single.selected, '');
  assert.equal(single.choose('left'), 'Mai stai');
});
