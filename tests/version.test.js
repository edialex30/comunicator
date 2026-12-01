// Versiunea din aplicație și cea din service worker trebuie să fie aceeași,
// altfel telefonul poate rămâne cu fișiere vechi după o actualizare.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { VERSION } from '../js/config.js';

function jsFiles(dir) {
  const out = [];
  for (const e of readdirSync(new URL(`../${dir}/`, import.meta.url), { withFileTypes: true })) {
    if (e.isDirectory()) out.push(...jsFiles(`${dir}/${e.name}`));
    else if (e.name.endsWith('.js')) out.push(`${dir}/${e.name}`);
  }
  return out;
}

test('fiecare fișier din js/ e în lista offline din sw.js', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  for (const f of jsFiles('js')) assert.ok(sw.includes(`'${f}'`), `${f} lipsește din sw.js`);
});

test('versiunea din sw.js e aceeași cu cea din config.js', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const m = sw.match(/const VERSION = '([^']+)'/);
  assert.ok(m, 'sw.js trebuie să conțină const VERSION');
  assert.equal(m[1], VERSION);
});

test('toate fișierele din lista offline a lui sw.js există', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const list = [...sw.matchAll(/'((?:js|css|icons|vendor|models)\/[^']+|index\.html|manifest\.webmanifest)'/g)].map(m => m[1]);
  assert.ok(list.length > 10);
  for (const f of list) {
    assert.doesNotThrow(() => readFileSync(new URL('../' + f, import.meta.url)), `lipsește ${f}`);
  }
});
