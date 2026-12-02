// Meniul însoțitorului (se deschide cu butonul ☰ din colț).

import { h, canFullscreen } from './dom.js';
import { HEAD_FEATURES } from '../screens/head-calibration.js';

export function featureButtons(app) {
  const features = [
    ['personalStart', 'Spun ce gândesc'],
    ...HEAD_FEATURES.map(f => [f.setup, f.label]),
    ['start', 'Scrie un mesaj'],
    ['ideaStart', 'Pornesc de la o idee'],
    ['measures', 'Măsurători'],
  ];
  return features.map(([screen, label]) => h('button', { type: 'button', class: 'btn menu-item',
    onclick: () => { app.menu.close(); app.openFeature(screen); } }, label));
}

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
    const head = a.headFeature();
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
        { class: 'menu-panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Meniu de funcții' },
        h('div', { class: 'menu-title' }, 'Funcții'),
        ...featureButtons(a),
        h('details', { class: 'menu-settings' }, h('summary', {}, 'Pentru însoțitor'),
          item('Reglaje și expresii', () => a.openWritingSettings()),
          a.started ? item('Ecran de test', () => a.show('test')) : null,
          a.started ? item(head ? 'Calibrează' : 'Calibrare', () => a.show(head?.calibration || 'calibration')) : null,
          a.started ? item(a.paused ? 'Reia' : 'Pune pe pauză', () => a.togglePauseManual()) : null,
          !['home', 'writingSettings', 'measures'].includes(a.mode) ?
            item(a.started && a.simMode ? 'Oprește simularea (folosește camera)' : 'Pornește simularea (fără cameră)', () => a.setSimulation(!(a.started && a.simMode))) : null,
          canFullscreen() ? item('Ecran complet', () => a.toggleFullscreen()) : null,
          item('Reîncarcă aplicația', () => location.reload(), 'btn-ghost')),
        a.mode !== 'home' ? item('Ecran principal', () => a.openWithoutCamera('home'), 'btn-ghost') : null,
        item('Închide meniul', () => {}, 'btn-ghost'),
        h('div', { class: 'menu-foot' }, `Comunicator · versiunea ${a.version} · etapa ${a.stage}`),
      ),
    );
    this.el.hidden = false;
    a.indicator.menuBtn.setAttribute('aria-expanded', 'true');
    a.indicator.root.inert = true;
    a.screenEl.inert = true;
    document.getElementById('sim-pad').inert = true;
    this.el.querySelector('button').focus();
    a.current?.onMenu?.();
  }

  close() {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.app.screenEl.inert = false;
    this.app.indicator.root.inert = false;
    document.getElementById('sim-pad').inert = false;
    this.app.indicator.menuBtn.setAttribute('aria-expanded', 'false');
    this.app.indicator.menuBtn.focus({ preventScroll: true });
    this.app.current?.onMenu?.();
  }
}
