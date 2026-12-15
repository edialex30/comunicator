// Indicatorul mic, mereu vizibil: fața se vede sau nu, ochii deschiși sau închiși, și bara care
// se umple cât timp ține ochii închiși (cu semne la pragul de selecție și la cel de pauză).

import { h } from './dom.js';

export class Indicator {
  constructor(root, app) {
    this.app = app;
    this.root = root;
    this.faceDot = h('span', { class: 'ind-face off', title: 'Fața' });
    this.eye = h('span', { class: 'ind-eye' }, '◉');
    this.fill = h('div', { class: 'ind-fill' });
    this.mk1 = h('i', { class: 'ind-mk' });
    this.mk2 = h('i', { class: 'ind-mk ind-mk2' });
    this.bar = h('div', { class: 'ind-bar', title: 'Ochi închiși: semnul alb = selecție, semnul albastru = pauză' }, this.fill, this.mk1, this.mk2);
    this.pause = h('span', { class: 'ind-badge ind-pause', hidden: true }, 'PAUZĂ');
    this.sim = h('span', { class: 'ind-badge ind-sim', hidden: true }, 'SIMULARE');
    this.homeBtn = h('button', { type: 'button', class: 'ind-home', onclick: () => app.openFeature('home') }, '← Acasă');
    this.menuBtn = h('button', { class: 'ind-menu', 'aria-label': 'Meniu de funcții', 'aria-expanded': 'false',
      'aria-haspopup': 'dialog', onclick: () => app.menu.toggle() }, '☰ ', h('span', {}, 'Funcții'));
    root.append(this.homeBtn, this.faceDot, this.eye, this.bar, this.pause, this.sim, this.menuBtn);
    this.setCameraOff();
  }

  update(f) {
    const p = this.app.pipeline;
    if (!p || !f) return;
    const cfg = p.gestures.cfg;
    const g = f.gesture;
    const max = cfg.pauseMs * 1.15;
    this.mk1.style.left = `${(100 * cfg.intentMs) / max}%`;
    this.mk2.style.left = `${(100 * cfg.pauseMs) / max}%`;
    let frac = 0;
    let cls = '';
    if (g.phase === 'closed') {
      frac = Math.min(1, g.closedMs / max);
      if (g.closedMs >= cfg.restMs) cls = 'rest';
      else if (g.closedMs >= cfg.pauseMs) cls = 'pause';
      else if (g.closedMs >= cfg.intentMs) cls = g.chained || this.app.paused ? 'chained' : 'ok';
      else cls = 'run';
    } else if (g.phase === 'up') {
      frac = Math.min(1, g.upMs / cfg.upHoldMs);
      cls = 'up';
    }
    this.fill.style.transform = `scaleX(${frac})`;
    this.fill.className = `ind-fill ${cls}`;
    this.faceDot.className = `ind-face ${f.face ? 'ok' : 'bad'}`;
    let eye = '◉';
    if (!f.face) eye = '?';
    else if (g.phase === 'closed') eye = '━';
    else if (g.phase === 'up') eye = '⬆';
    if (this.eye.textContent !== eye) this.eye.textContent = eye;
  }

  setPaused(paused) {
    this.pause.hidden = !paused;
  }

  setCapture(simulation) {
    this.root.classList.remove('idle');
    this.sim.hidden = !simulation;
    this.root.classList.toggle('is-sim', !!simulation);
  }

  setCameraOff() {
    this.root.classList.add('idle');
    this.root.classList.remove('is-sim');
    this.sim.hidden = true;
    this.faceDot.className = 'ind-face off';
    this.fill.style.transform = 'scaleX(0)';
  }
}
