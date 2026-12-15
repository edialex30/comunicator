// Versiunea din aplicație și cea din service worker trebuie să fie aceeași,
// altfel telefonul poate rămâne cu fișiere vechi după o actualizare.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VERSION } from '../js/config.js';

const root = new URL('../', import.meta.url);

function dependencies() {
  const files = new Set();
  function visit(url) {
    const name = url.href.slice(root.href.length);
    if (files.has(name)) return;
    files.add(name);
    if (!name.startsWith('js/')) return;
    const source = readFileSync(url, 'utf8');
    // Include și importurile dinamice pentru cameră și MediaPipe.
    for (const [, path] of source.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"](\.[^'"]+)['"]/g)) {
      visit(new URL(path, url));
    }
  }
  const html = readFileSync(new URL('index.html', root), 'utf8');
  for (const [, path] of html.matchAll(/<script\b[^>]*src="([^"]+)"/g)) visit(new URL(path, root));
  return files;
}

test('lista offline include exact modulele noii aplicații, inclusiv camera încărcată la cerere', () => {
  const sw = readFileSync(new URL('sw.js', root), 'utf8');
  const actual = new Set([...sw.matchAll(/'((?:js\/.*\.js|vendor\/.*\.mjs))'/g)].map(m => m[1]));
  const expected = dependencies();
  assert.ok(expected.has('js/app.js') && expected.has('js/detection/pipeline.js'));
  assert.ok(expected.has('vendor/mediapipe/vision_bundle.mjs'));
  assert.deepEqual(actual, expected);
  assert.doesNotMatch(sw, /vendor\/ro\//);
  for (const file of expected) {
    if (!file.startsWith('js/')) continue;
    assert.doesNotMatch(readFileSync(new URL(file, root), 'utf8'), /vendor\/ro\/|\bPredictor\b/);
  }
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
