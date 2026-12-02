// Avertismente mari pentru însoțitor: fața nu se vede, lumină slabă sau din spate, telefon prea
// departe sau prea aproape, camera oprită, sunet oprit. Apar doar după câteva secunde, ca să nu
// clipească pe ecran la fiecare mișcare.

import { h, isIOS } from './dom.js';

const CAMERA_HELP = {
  denied: () =>
    isIOS()
      ? 'iPhone: Configurări → Safari → Cameră → Permite. Apoi redeschideți aplicația și apăsați PORNEȘTE.'
      : 'Permiteți accesul la cameră din bara de adrese a browserului (iconița cu lacăt), apoi apăsați PORNEȘTE.',
  notfound: () => 'Verificați că dispozitivul are o cameră și că nu e acoperită.',
  busy: () => 'Închideți alte aplicații care folosesc camera (apel video, cameră foto).',
  unsupported: () => 'Deschideți aplicația de la adresa https (nu dintr-un fișier).',
  other: () => 'Încercați din nou. Dacă nu merge, reporniți telefonul.',
};

export function cameraHelp(code) {
  return (CAMERA_HELP[code] || CAMERA_HELP.other)();
}

export class Warnings {
  constructor(root, app) {
    this.root = root;
    this.app = app;
    this.since = {};
    this.lastKey = null;
    this.timer = setInterval(() => this.evaluate(), 500);
  }

  // Condiția e adevărată de cel puțin `delay` ms?
  _held(key, active, delay) {
    const now = performance.now();
    if (!active) {
      delete this.since[key];
      return false;
    }
    if (this.since[key] == null) this.since[key] = now;
    return now - this.since[key] >= delay;
  }

  evaluate() {
    const app = this.app;
    const p = app.pipeline;
    const list = [];
    if (app.started && p) {
      const st = p.status;
      const f = p.lastFrame;
      const live = !st.sim && st.camera.state === 'running' && st.detector.state === 'ready';
      const face = !!(f && f.face);
      const L = st.light;
      const box = face && f.feats ? f.feats.box : null;
      const eyes = face && f.feats ? f.feats.eyes : null;

      const camErr = !st.sim && st.camera.state === 'error';
      const camRestart = !st.sim && st.camera.state === 'restarting';
      const detErr = !st.sim && st.detector.state === 'error';
      const noFace = this._held('noFace', live && !face, 3000);
      const dark = this._held('dark', live && face && L && L.face != null && L.face < 45, 3000);
      const backlight = this._held('back', live && face && L && L.face != null && L.bg != null && L.bg - L.face > 70, 5000);
      const far = this._held('far', live && face && box && box.w < 0.18, 3000);
      const near = this._held('near', live && face && box && box.w > 0.9, 3000);
      const edge = this._held('edge', live && face && eyes && (eyes.x0 < 0.04 || eyes.x1 > 0.96 || eyes.y < 0.06 || eyes.y > 0.94), 3000);
      const slow = this._held('slow', live && st.fps > 0 && st.fps < 8, 6000);
      const audio = this._held('audio', !!app.sound.ctx && !app.sound.running, 2500);

      if (camErr) {
        const e = st.camera.error || { code: 'other', message: '' };
        list.push({ level: 'bad', title: 'CAMERA NU MERGE', text: `${e.message} ${(CAMERA_HELP[e.code] || CAMERA_HELP.other)()}` });
      }
      if (camRestart) list.push({ level: 'warn', title: 'CAMERA SE REPORNEȘTE', text: 'Așteptați câteva secunde.' });
      if (detErr) list.push({ level: 'bad', title: 'DETECȚIA NU A PORNIT', text: `${st.detector.error || ''} Reîncărcați aplicația din meniu.` });
      if (noFace && app.mode !== 'headCalibration') list.push({ level: 'bad', title: 'NU VĂD FAȚA', text: 'Puneți telefonul în fața lui, la 30–40 cm, cu lumină pe față.' });
      if (dark) list.push({ level: 'warn', title: 'LUMINĂ SLABĂ', text: 'Aprindeți o lumină care să-i lumineze fața (din față sau din lateral).' });
      if (backlight) list.push({ level: 'warn', title: 'LUMINĂ DIN SPATE', text: 'Fereastra sau lampa e în spatele lui. Lumina trebuie să vină din față.' });
      if (far) list.push({ level: 'warn', title: 'TELEFONUL E PREA DEPARTE', text: 'Apropiați-l la 30–40 cm de față.' });
      if (near) list.push({ level: 'warn', title: 'TELEFONUL E PREA APROAPE', text: 'Depărtați-l puțin.' });
      if (edge) list.push({ level: 'warn', title: 'OCHII SUNT LA MARGINEA IMAGINII', text: 'Centrați telefonul în fața lui.' });
      if (slow) list.push({ level: 'warn', title: 'DETECȚIE LENTĂ', text: 'Închideți alte aplicații și țineți telefonul la încărcat.' });
      if (audio) list.push({ level: 'warn', title: 'SUNETUL E OPRIT', text: 'Atingeți ecranul o dată ca să pornească sunetul.' });
    }
    this.render(list);
  }

  render(list) {
    const top = list[0] || null;
    const key = top ? `${top.title}|${top.text}|${list.length}` : null;
    if (key === this.lastKey) return;
    this.lastKey = key;
    if (!top) {
      this.root.replaceChildren();
      this.root.hidden = true;
      return;
    }
    this.root.hidden = false;
    this.root.replaceChildren(
      h(
        'div',
        { class: `warn ${top.level}`, role: 'alert' },
        h('div', { class: 'warn-title' }, top.title),
        h('div', { class: 'warn-text' }, top.text),
        list.length > 1 ? h('div', { class: 'warn-more' }, `+ încă ${list.length - 1} ${list.length === 2 ? 'avertisment' : 'avertismente'}`) : null,
      ),
    );
  }
}
