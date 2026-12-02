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
    const head = ['headCalibration', 'headAnswers'].includes(a.mode);
    if (a.starting) return;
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
        item('Răspunsuri NU / DA · semn din degete', () => a.startAssisted('answers')),
        item('Răspunsuri NU / DA · cu capul', () => {
          if (a.started) return a.show(a.headDestination());
          a.show('answers');
          return a.start({ target: 'answers' });
        }),
        a.started ? item(a.simMode ? 'Tastatură în simulare' : 'Scrie cu camera', () => a.show(a.writingDestination())) : null,
        item('Scriere cu însoțitor', () => a.startAssisted()),
        item('Reglaje și expresii', () => a.openWritingSettings()),
        !a.started && a.mode !== 'start' ? item('Înapoi la pornire', () => a.show('start')) : null,
        a.started ? item('Ecran de test', () => a.show('test')) : null,
        a.started ? item(head ? 'Calibrare NU / DA' : 'Calibrare', () => a.show(head ? 'headCalibration' : 'calibration')) : null,
        a.started ? item(a.paused ? 'Reia (scoate din pauză)' : 'Pune pe pauză', () => a.togglePauseManual()) : null,
        item(a.simMode ? 'Oprește simularea (folosește camera)' : 'Pornește simularea (fără cameră)', () => a.setSimulation(!a.simMode)),
        canFullscreen() ? item('Ecran complet', () => a.toggleFullscreen()) : null,
        item('Reîncarcă aplicația', () => location.reload(), 'btn-ghost'),
        item('Închide meniul', () => {}, 'btn-ghost'),
        h('div', { class: 'menu-foot' }, `Comunicator · versiunea ${a.version} · etapa ${a.stage}`),
      ),
    );
    this.el.hidden = false;
    a.current?.onMenu?.();
  }

  close() {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.app.current?.onMenu?.();
  }
}
