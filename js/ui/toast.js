// Mesaj scurt, care dispare singur.

import { h } from './dom.js';

let el = null;
let timer = null;

export function showToast(text, ms = 3500, kind = '') {
  if (!el) {
    el = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(el);
  }
  el.textContent = text;
  el.className = `toast show ${kind}`;
  clearTimeout(timer);
  timer = setTimeout(() => {
    el.className = `toast ${kind}`;
  }, ms);
}
