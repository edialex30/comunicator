// Jurnalul de evenimente (pentru ecranul de test) și jurnalul de erori (păstrat local).

import { load, save } from './store.js';

const MAX_EVENTS = 80;
const MAX_ERRORS = 40;

const listeners = new Set();
export const events = [];
export const errors = load('errors', []);

export function logEvent(type, text, data) {
  const entry = { t: Date.now(), type, text, data };
  events.unshift(entry);
  if (events.length > MAX_EVENTS) events.length = MAX_EVENTS;
  for (const fn of listeners) {
    try { fn(entry); } catch { /* un ascultător stricat nu oprește restul */ }
  }
  return entry;
}

export function onEvent(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function logError(where, err) {
  let msg;
  if (err instanceof Error) msg = err.message || String(err);
  else if (err && typeof err === 'object' && 'message' in err) msg = String(err.message);
  else msg = String(err);
  const entry = { t: Date.now(), where, msg: msg.slice(0, 300) };
  errors.unshift(entry);
  if (errors.length > MAX_ERRORS) errors.length = MAX_ERRORS;
  save('errors', errors);
  try { console.warn(`[${where}]`, err); } catch { /* fără consolă */ }
  return entry;
}

export function clearErrors() {
  errors.length = 0;
  save('errors', errors);
}
