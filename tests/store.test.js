import test from 'node:test';
import assert from 'node:assert/strict';
import { readDraft, saveDraft } from '../js/store.js';

test('ciorna rămâne disponibilă în sesiune dacă salvarea e refuzată, separat de simulare', t => {
  const data = new Map();
  let blocked = false;
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => data.get(key),
    setItem(key, value) {
      if (blocked) throw new Error('Spațiu insuficient');
      data.set(key, value);
    },
  } });
  assert.equal(saveDraft('draft', 'Înainte'), true);
  blocked = true;
  assert.equal(saveDraft('draft', 'Acum'), false);
  assert.deepEqual(readDraft('draft'), { text: 'Acum', temporary: true });
  assert.deepEqual(readDraft('draftSim'), { text: '', temporary: false });
  saveDraft('draft', '');
  assert.deepEqual(readDraft('draft'), { text: '', temporary: true });
  blocked = false;
  assert.equal(saveDraft('draft', 'Alt mesaj'), true);
  assert.deepEqual(readDraft('draft'), { text: 'Alt mesaj', temporary: false });
  assert.equal(data.get('comunicator.draft'), '"Alt mesaj"');
});
