import { h } from '../ui/dom.js';
import { MovementInput, headAnswerSettings } from '../movements.js';

export function createAnswersScreen(app, camera) {
  const s = app.settings;
  const input = camera ? new MovementInput(headAnswerSettings(s), app.headPair()) : null;
  let waiting = !camera;
  let answer = '';
  let busy = false;
  const title = h('h1', {}, 'Răspunsuri');
  const prompt = h('p', { class: 'answer-prompt', role: 'status' });
  const option = (value, arrow) => h('button', {
    type: 'button', class: 'answer-option', 'aria-label': value, onclick: () => select(value),
  }, h('span', { class: 'answer-arrow', 'aria-hidden': 'true' }, arrow), h('strong', {}, value));
  const no = option('NU', '←');
  const yes = option('DA', '→');
  const next = h('button', { class: 'btn btn-primary', onclick: () => {
    if (busy || app.paused) return;
    input?.reset();
    answer = '';
    waiting = true;
    draw();
  } });
  const cameraButton = h('button', { class: 'btn', onclick: () => camera
    ? app.startAssisted('answers') : app.start({ target: 'answers' }) },
    camera ? 'Folosește semnul din degete' : 'Activează răspunsul cu capul');
  const writeButton = h('button', { class: 'btn btn-ghost', onclick: () => {
    if (camera) app.startAssisted('start');
    else app.show('start');
  } }, 'Scrie un mesaj');
  const settings = h('button', { class: 'btn btn-ghost', onclick: () => app.openWritingSettings() }, 'Reglaje și expresii');
  const status = h('p', { class: 'start-status', role: 'status' });
  const el = h('section', { class: 'screen answers' }, title, prompt, h('div', { class: 'answer-pair' }, no, yes),
    next, status, h('div', { class: 'answer-tools' }, cameraButton, writeButton, settings));
  el.style.setProperty('--write-scale', s.fontPercent / 100);
  el.style.setProperty('--answer-focus', s.focusColor);
  el.style.setProperty('--answer-ink', s.focusInk);
  function select(value) {
    if (!waiting || busy || app.paused || app.menu.isOpen || document.hidden) return;
    waiting = false;
    answer = value;
    if (!app.wake.active) app.wake.enable();
    if (s.playTick) {
      if (!app.sound.running) app.sound.unlock();
      app.sound.play('caught');
    }
    draw();
  }
  function draw() {
    for (const [button, value] of [[no, 'NU'], [yes, 'DA']]) {
      button.disabled = !waiting || busy || app.paused;
      button.classList.toggle('chosen', answer === value);
    }
    el.classList.toggle('answered', !!answer);
    prompt.textContent = answer ? 'Răspuns ales · ' + answer : app.paused ? 'Pauză'
      : camera ? (waiting ? 'Întoarce capul spre răspunsul dorit.' : 'Pune întrebarea, apoi apasă „Așteaptă răspunsul”.')
      : 'Pune o întrebare. Când vezi semnul din degete, atinge răspunsul lui.';
    next.textContent = answer ? 'Întrebare nouă' : 'Așteaptă răspunsul';
    next.hidden = waiting;
    next.disabled = busy || app.paused;
    cameraButton.disabled = writeButton.disabled = settings.disabled = busy;
  }
  function reset() { input?.reset(); draw(); }
  draw();
  document.addEventListener('visibilitychange', reset);
  return {
    el, mount() { if (!app.wake.wanted) app.wake.enable(); }, onMenu: reset, onPause: reset,
    setStatus(text, error = false) {
      busy = !!text && !error;
      status.textContent = text;
      status.classList.toggle('error', error);
      draw();
    },
    onFrame(f) {
      if (!input || !waiting || app.paused || app.menu.isOpen || document.hidden) return;
      const value = input.update(f);
      if (value) select(value);
    },
    unmount() { document.removeEventListener('visibilitychange', reset); },
  };
}
