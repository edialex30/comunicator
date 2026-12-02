// Ecranul de pornire. Butonul PORNEȘTE e necesar: browserele (mai ales pe iPhone) nu lasă o
// pagină să pornească sunetul, vocea și camera fără o apăsare făcută de un om.

import { h, isIOS, isStandalone, fmtDate } from '../ui/dom.js';

export function createStartScreen(app) {
  const status = h('p', { class: 'start-status', role: 'status', 'aria-live': 'polite' });
  const btn = h('button', { class: 'btn btn-start', onclick: () => app.start({ simulation: false }) }, 'PORNEȘTE');
  const simBtn = h('button', { class: 'btn btn-ghost', onclick: () => app.start({ simulation: true }) }, 'Pornește în simulare (fără cameră)');
  const cal = app.cals.real;
  const calInfo = cal
    ? `Calibrare salvată: ${fmtDate(cal.createdAt)} · calitate ${cal.quality}.`
    : 'Încă nu există o calibrare pe acest dispozitiv. Ea pornește automat după PORNEȘTE.';

  const hints = [];
  if (isIOS() && !isStandalone()) {
    hints.push(
      h(
        'div',
        { class: 'hint' },
        h('strong', {}, 'Ecran complet pe iPhone: '),
        'în Safari apăsați Distribuie (pătratul cu săgeată în sus) → „Adaugă pe ecranul principal”, apoi deschideți aplicația de pe iconiță. ',
        'Calibrați din aplicația deschisă de pe iconiță: Safari și aplicația instalată își păstrează datele separat.',
      ),
    );
  }

  const el = h(
    'section',
    { class: 'screen start' },
    h('h1', { class: 'start-title' }, 'Comunicator'),
    h('p', { class: 'start-sub' }, 'Scrie cu privirea, literă cu literă.'),
    btn,
    h('p', { class: 'start-help' }, 'Apăsați o dată ca să porniți camera, sunetul și vocea.'),
    status,
    h('button', { class: 'btn', onclick: () => app.startAssisted() }, 'Scriere cu însoțitor'),
    h('button', { class: 'btn btn-ghost', onclick: () => app.openWritingSettings() }, 'Reglaje și expresii'),
    simBtn,
    h('p', { class: 'start-info' }, calInfo),
    ...hints,
  );

  return {
    el,
    setStatus(text, isError = false) {
      status.textContent = text || '';
      status.classList.toggle('error', !!isError);
      const busy = !!text && !isError;
      btn.disabled = busy;
      simBtn.disabled = busy;
      btn.textContent = isError ? 'ÎNCEARCĂ DIN NOU' : 'PORNEȘTE';
    },
  };
}
