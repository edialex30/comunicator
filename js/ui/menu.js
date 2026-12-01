// Meniul însoțitorului (se deschide cu butonul ☰ din colț).

import { h, canFullscreen } from './dom.js';

export class Menu {
  constructor(app) {
    this.app = app;
    this.el = h('div', { class: 'menu', hidden: true, onclick: e => e.target === this.el && this.close() });
    document.body.append(this.el);
  }

  get isOpen() {
    return !this.el.hidden;
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  open() {
    const a = this.app;
    const item = (label, fn, cls = '') =>
      h(
        'button',
        {
          class: `btn menu-item ${cls}`,
          onclick: () => {
            this.close();
            fn();
          },
        },
        label,
      );
    this.el.replaceChildren(
      h(
        'div',
        { class: 'menu-panel', role: 'dialog', 'aria-label': 'Meniu însoțitor' },
        h('div', { class: 'menu-title' }, 'Meniu însoțitor'),
        a.started ? item('Ecran de test', () => a.show('test')) : null,
        a.started ? item('Calibrare', () => a.show('calibration')) : null,
        a.started ? item(a.paused ? 'Reia (scoate din pauză)' : 'Pune pe pauză', () => a.togglePauseManual()) : null,
        item(a.simMode ? 'Oprește simularea (folosește camera)' : 'Pornește simularea (fără cameră)', () => a.setSimulation(!a.simMode)),
        canFullscreen() ? item('Ecran complet', () => a.toggleFullscreen()) : null,
        item('Reîncarcă aplicația', () => location.reload(), 'btn-ghost'),
        item('Închide meniul', () => {}, 'btn-ghost'),
        h('div', { class: 'menu-foot' }, `Comunicator · versiunea ${a.version} · etapa ${a.stage}`),
      ),
    );
    this.el.hidden = false;
  }

  close() {
    this.el.hidden = true;
  }
}
