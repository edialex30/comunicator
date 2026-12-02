import { h } from '../ui/dom.js';
import { MovementInput, headAnswerSettings } from '../movements.js';

export function createAnswersScreen(app) {
  const s = app.settings;
  const input = new MovementInput(headAnswerSettings(s), app.headPair());
  let waiting = false;
  let answer = '';
  const title = h('h1', {}, 'DA/NU din cap');
  const prompt = h('p', { class: 'answer-prompt', role: 'status' });
  const option = (value, arrow) => h('div', { class: 'answer-option' },
    h('span', { class: 'answer-arrow', 'aria-hidden': 'true' }, arrow), h('strong', {}, value));
  const no = option('NU', '←');
  const yes = option('DA', '→');
  const next = h('button', { class: 'btn btn-primary', onclick: () => {
    if (app.paused) return;
    input.reset();
    answer = '';
    waiting = true;
    draw();
  } });
  const calibrate = h('button', { class: 'btn btn-ghost', onclick: () => app.show('headCalibration') }, 'Calibrează');
  const el = h('section', { class: 'screen answers' }, title, prompt, h('div', { class: 'answer-pair' }, no, yes),
    next, h('div', { class: 'answer-tools' }, calibrate));
  el.style.setProperty('--write-scale', s.fontPercent / 100);
  el.style.setProperty('--answer-focus', s.focusColor);
  el.style.setProperty('--answer-ink', s.focusInk);
  function select(value) {
    if (!waiting || app.paused || app.menu.isOpen || document.hidden) return;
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
    no.classList.toggle('chosen', answer === 'NU');
    yes.classList.toggle('chosen', answer === 'DA');
    el.classList.toggle('answered', !!answer);
    prompt.textContent = answer ? 'Răspuns ales · ' + answer : app.paused ? 'Pauză'
      : waiting ? 'Întoarce capul spre răspunsul dorit.' : 'Pune întrebarea, apoi apasă „Așteaptă răspunsul”.';
    next.textContent = answer ? 'Întrebare nouă' : 'Așteaptă răspunsul';
    next.hidden = waiting;
    next.disabled = calibrate.disabled = app.paused;
  }
  function reset() { input.reset(); draw(); }
  draw();
  document.addEventListener('visibilitychange', reset);
  return {
    el, mount() { if (!app.wake.wanted) app.wake.enable(); }, onMenu: reset, onPause: reset,
    onFrame(f) {
      if (!waiting || app.paused || app.menu.isOpen || document.hidden) return;
      const value = input.update(f);
      if (value) select(value);
    },
    unmount() { document.removeEventListener('visibilitychange', reset); },
  };
}
