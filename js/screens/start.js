// Ecranul de pornire. Butonul PORNEȘTE e necesar: browserele (mai ales pe iPhone) nu lasă o
// pagină să pornească sunetul, vocea și camera fără o apăsare făcută de un om.

import { h, isIOS, isStandalone } from '../ui/dom.js';
import { ACTIONS } from '../movements.js';
import { WordIndex, encode } from '../quick-writing.js';
import { vocabulary } from './writing-settings.js';

export function createHomeScreen(app) {
  const status = h('p', { class: 'start-status', role: 'status' });
  const start = h('button', { type: 'button', class: 'btn btn-start', onclick: () => app.start() }, 'Pornește scrierea');
  const demo = h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => app.start({ simulation: true }) }, 'Încearcă fără cameră');
  const sample = new WordIndex(app.settings, vocabulary(app.settings), []).matches(encode('VA'))[0] === 'Vreau apă';
  const el = h('section', { class: 'screen home' },
    h('header', { class: 'home-brand' }, h('img', { src: 'icons/icon-192.png', alt: '', width: 58, height: 58 }), 'Comunicator'),
    h('div', { class: 'home-main' },
      h('h1', {}, 'Scrie cu privirea și capul'),
      h('p', {}, 'Privește în sus sau în jos. Întoarce capul la stânga sau la dreapta. Revino la mijloc după fiecare gest.'),
      sample && h('div', { class: 'home-example' },
        h('strong', {}, '„Vreau apă”'),
        h('div', {}, h('span', {}, h('b', {}, '↓'), 'V'), h('span', {}, h('b', {}, '↑'), 'A'),
          h('span', {}, h('b', {}, '↑'), 'Ține pentru a alege'))),
      start, demo, status,
      h('p', { class: 'home-note' }, 'La prima pornire cu camera, urmează pașii de calibrare.')));
  return { el, setStatus(text, error = false) {
    status.textContent = text;
    status.classList.toggle('error', error);
    start.disabled = demo.disabled = !!text && !error;
  } };
}

export function createStartScreen(app) {
  const ideas = app.writingKind === 'idea';
  const personal = app.writingKind === 'personal';
  const status = h('p', { class: 'start-status', role: 'status', 'aria-live': 'polite' });
  const savedMode = app.settings.writeGesture;
  const start = (mode, simulation = false) => {
    if (app.starting) return;
    app.settings.writeGesture = mode;
    app.saveSettings();
    return app.start({ simulation });
  };
  const btn = h('button', { class: 'btn btn-start', onclick: () => start('headEyes') }, 'Pornește cu capul și privirea');
  const saved = h('button', { class: 'btn', hidden: savedMode === 'headEyes', onclick: () => start(savedMode) },
    'Pornește cu reglajul salvat · ' + ({ gaze: 'privire în sus', blink: 'clipit', custom: 'gesturi personalizate' }[savedMode] || ''));
  const simBtn = h('button', { class: 'btn btn-ghost', onclick: () => start(savedMode, true) }, 'Încearcă fără cameră');
  const cmds = app.settings.headEyeBindings;
  const legend = [['left', '← Cap'], ['right', 'Cap →'], ['up', '↑ Ochi'], ['down', '↓ Ochi']]
    .filter(([id]) => cmds[id] !== 'off').map(([id, label]) => h('li', {}, h('strong', {}, label), ACTIONS[cmds[id]]));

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
    h('h1', { class: 'start-title' }, personal ? 'Spun ce gândesc' : ideas ? 'Pornesc de la o idee' : 'Scrie un mesaj'),
    personal && h('p', { class: 'start-help' }, 'Când vrei să scrii, folosește gestul „Alege”. Poți începe cu o literă sau cu un început de frază.'),
    ideas && h('p', { class: 'start-help' }, 'Alege primele litere ale cuvintelor. De exemplu, „msp” poate propune „Mai stai puțin cu mine”. Poți edita sugestia sau scrie mesajul literă cu literă.'),
    btn,
    saved,
    status,
    h('ul', { class: 'plain start-gestures' }, ...legend),
    h('p', { class: 'start-help muted' }, 'La prima pornire, urmează pașii de calibrare. Revino la mijloc între gesturi.'),
    simBtn,
    h('button', { class: 'btn btn-ghost', onclick: () => app.openWritingSettings() }, 'Reglaje și expresii'),
    ...hints,
  );

  return {
    el,
    setStatus(text, isError = false) {
      status.textContent = text || '';
      status.classList.toggle('error', !!isError);
      const busy = !!text && !isError;
      btn.disabled = saved.disabled = simBtn.disabled = busy;
    },
  };
}
