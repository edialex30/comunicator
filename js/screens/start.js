// Ecranul de pornire. Butonul PORNEȘTE e necesar: browserele (mai ales pe iPhone) nu lasă o
// pagină să pornească sunetul, vocea și camera fără o apăsare făcută de un om.

import { h, isIOS, isStandalone } from '../ui/dom.js';
import { ACTIONS } from '../movements.js';
import { featureButtons } from '../ui/menu.js';

export function createHomeScreen(app) {
  return { el: h('section', { class: 'screen feature-home' }, h('h1', {}, 'Comunicator'),
    h('h2', {}, 'Alege o funcție'), ...featureButtons(app)) };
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
  const simBtn = h('button', { class: 'btn btn-ghost', onclick: () => start(savedMode, true) }, 'Simulează controlul salvat');
  const cmds = app.settings.headEyeBindings;
  const legend = [['left', '← Cap'], ['right', 'Cap →'], ['up', '↑ Ochi'], ['down', '↓ Ochi']]
    .filter(([id]) => cmds[id] !== 'off').map(([id, label]) => h('li', {}, h('strong', {}, label), ' · ' + ACTIONS[cmds[id]]));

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
    personal && h('p', { class: 'start-help' }, 'Lasă telefonul pregătit. Când vrei să scrii, folosește gestul „Alege”. Poți începe cu orice literă sau poți alege un început de frază.'),
    ideas && h('p', { class: 'start-help' }, 'Alege primele litere ale cuvintelor. De exemplu, „msp” poate propune „Mai stai puțin cu mine”. Poți edita sugestia sau scrie mesajul literă cu literă.'),
    btn,
    h('ul', { class: 'plain start-gestures' }, ...legend),
    h('p', { class: 'start-help' }, 'Prima dată, camera te ghidează prin pozițiile de calibrare. Între două gesturi, revino la mijloc.'),
    status,
    saved,
    h('button', { class: 'btn btn-ghost', onclick: () => app.openWritingSettings() }, 'Reglaje și expresii'),
    simBtn,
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
