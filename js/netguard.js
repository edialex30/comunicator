// Garanția că aplicația nu trimite nimic în afara dispozitivului: orice cerere către alt server
// e refuzată înainte să plece. Biblioteca MediaPipe încearcă să trimită statistici de performanță
// la Google — aici sunt oprite. A doua barieră e regula CSP din index.html.

const blocked = [];
let notify = null;

function isLocal(u) {
  try {
    const url = new URL(u, location.href);
    if (url.protocol === 'data:' || url.protocol === 'blob:') return true;
    return url.origin === location.origin;
  } catch {
    return false;
  }
}

function report(u) {
  let host = '?';
  try {
    host = new URL(u, location.href).host;
  } catch {
    // adresă invalidă
  }
  blocked.push({ t: Date.now(), host });
  if (blocked.length > 50) blocked.shift();
  try {
    notify?.(host);
  } catch {
    // ignorăm
  }
}

const MESSAGE = 'Blocat: aplicația nu trimite date în afara dispozitivului.';

export function installNetGuard(onBlock) {
  notify = onBlock || null;
  const origFetch = window.fetch;
  if (origFetch && !origFetch.__guarded) {
    const guarded = function (input, init) {
      const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input && input.url;
      if (u && !isLocal(u)) {
        report(u);
        return Promise.reject(new TypeError(MESSAGE));
      }
      return origFetch.call(this, input, init);
    };
    guarded.__guarded = true;
    window.fetch = guarded;
  }
  const X = window.XMLHttpRequest;
  if (X && !X.prototype.open.__guarded) {
    const open = X.prototype.open;
    const guardedOpen = function (method, u, ...rest) {
      if (!isLocal(u)) {
        report(u);
        throw new TypeError(MESSAGE);
      }
      return open.call(this, method, u, ...rest);
    };
    guardedOpen.__guarded = true;
    X.prototype.open = guardedOpen;
  }
  if (navigator.sendBeacon && !navigator.sendBeacon.__guarded) {
    const sb = navigator.sendBeacon.bind(navigator);
    const guardedBeacon = (u, data) => {
      if (!isLocal(u)) {
        report(u);
        return false;
      }
      return sb(u, data);
    };
    guardedBeacon.__guarded = true;
    navigator.sendBeacon = guardedBeacon;
  }
}

export function blockedRequests() {
  return blocked.slice();
}
