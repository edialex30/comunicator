// Mici ajutoare pentru interfață.

const PROPS = new Set(['value', 'checked', 'selected', 'disabled', 'hidden']);

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || (v === false && !PROPS.has(k))) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') Object.assign(el.style, v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (PROPS.has(k)) el[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Progresul vine din cadrele analizate, fără un cronometru separat în interfață.
export function showHold(el, progress) {
  if (progress > 0) el.style.setProperty('--hold', String(progress));
  else el.style.removeProperty('--hold');
}

export const fmtNum = (x, d = 2) =>
  typeof x === 'number' && Number.isFinite(x) ? x.toFixed(d).replace('.', ',') : '—';

export const fmtSec = ms => `${fmtNum(ms / 1000, 2)} s`;

export const fmtTime = ts =>
  new Date(ts).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

export const fmtDate = ts =>
  ts
    ? new Date(ts).toLocaleString('ro-RO', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : '—';

export function isIOS() {
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isAndroid() {
  return /Android/i.test(navigator.userAgent || '');
}

export function isStandalone() {
  const mm = q => !!(window.matchMedia && window.matchMedia(q).matches);
  return mm('(display-mode: standalone)') || mm('(display-mode: fullscreen)') || navigator.standalone === true;
}

export function canFullscreen() {
  return !!document.documentElement.requestFullscreen && !isIOS();
}
