import { h, showHold } from '../ui/dom.js';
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
    waiting = !waiting;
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
  function feedback(visible) {
    showHold(no, input.held === 'left' ? input.progress : 0);
    showHold(yes, input.held === 'right' ? input.progress : 0);
    const text = answer ? 'Răspuns ales · ' + answer : app.paused ? 'Pauză'
      : !waiting ? 'Pune întrebarea, apoi apasă „Așteaptă răspunsul”.'
      : !visible ? 'Aștept să văd fața.'
      : !input.ready ? 'Revino cu fața spre ecran.'
      : input.held ? 'Menține poziția pentru a confirma.'
      : 'Întoarce capul spre răspunsul dorit.';
    if (prompt.textContent !== text) prompt.textContent = text;
  }
  function draw() {
    no.classList.toggle('chosen', answer === 'NU');
    yes.classList.toggle('chosen', answer === 'DA');
    el.classList.toggle('answered', !!answer);
    feedback(false);
    next.textContent = answer ? 'Întrebare nouă' : waiting ? 'Anulează așteptarea' : 'Așteaptă răspunsul';
    next.classList.toggle('btn-primary', !waiting);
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
      else feedback(f.face);
    },
    unmount() { document.removeEventListener('visibilitychange', reset); },
  };
}
