// Compară forme distincte, fiecare cu aceeași pondere. Nu simulează viteza unei persoane.
import { readFileSync } from 'node:fs';
import { DEFAULT_SETTINGS } from '../js/config.js';
import { DEFAULT_PHRASES, SpellingBoard } from '../js/spelling.js';
import { WordIndex, encode, LETTERS } from '../js/quick-writing.js';

const words = readFileSync(new URL('../vendor/ro/words.txt', import.meta.url), 'utf8').trim().split(/\s+/u);
const sample = words.slice(0, 3000);
const index = new WordIndex(DEFAULT_SETTINGS, DEFAULT_PHRASES, words);

function compare(label, rank) {
  const ranks = sample.map(rank);
  console.log(label, ranks.filter(r => r === 0).length,
    ranks.filter(r => r >= 0 && r < 3).length, 'din', sample.length);
}

for (const groups of [
  ['AĂÂBCDEFGHIÎ', 'JKLMNOPQRSȘ', 'TȚUVWXYZ'],
  ['AĂÂBCDEF', 'GHIÎJKL', 'MNOPQRSȘ', 'TȚUVWXYZ'],
  LETTERS,
]) {
  const count = new Map();
  compare(groups.join(' / '), word => {
    const code = [...word.toLocaleUpperCase('ro')].map(c => groups.findIndex(g => g.includes(c))).join('');
    const n = count.get(code) || 0;
    count.set(code, n + 1);
    return n;
  });
}
compare('Cu expresiile și prioritățile inițiale', word =>
  index.matches(encode(word)).findIndex(w => w.toLocaleLowerCase('ro') === word));

// O singură unitate pentru fiecare gest, indiferent de durata acestuia.
// La tastatura clasică, parcurgem lista în direcția mai scurtă și alegem
// litera. Verificăm și completările disponibile după fiecare literă.
function classic(word) {
  const b = new SpellingBoard('', DEFAULT_PHRASES, DEFAULT_SETTINGS);
  const cost = i => Math.min(i, b.items.length - i) + 1;
  let total = 0, best = Infinity;
  for (const letter of word) {
    const suggestion = b.items.findIndex(i => i.action === 'complete' && i.label.toLowerCase() === word);
    if (suggestion >= 0) best = Math.min(best, total + cost(suggestion));
    const pos = b.items.findIndex(i => i.action === 'letter' && i.value === letter.toLocaleUpperCase('ro'));
    if (pos < 0) return best;
    total += cost(pos);
    b.next(pos);
    b.choose();
  }
  return Math.min(total, best);
}

function quick(word) {
  const code = encode(word);
  let best = Infinity;
  for (let length = 1; length <= code.length; length++) {
    const pos = index.matches(code.slice(0, length)).slice(0, 3).findIndex(w => w.toLocaleLowerCase('ro') === word);
    if (pos >= 0) best = Math.min(best, length + 1 + Math.ceil(pos / 2));
  }
  return best;
}

console.log('Cuvânt | gesturi clasice | gesturi rapide');
for (const word of ['apă', 'bine', 'dor', 'mama', 'muzică', 'mulțumesc', 'vreau']) {
  console.log(word, classic(word), quick(word));
}
