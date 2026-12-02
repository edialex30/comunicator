import { h } from '../ui/dom.js';
import { MovementInput, headAnswerSettings, trainMovement, validHeadPair } from '../movements.js';

export function createHeadCalibration(app) {
  const steps = ['Capul la mijloc', 'Capul spre stânga lui · NU', 'Capul spre dreapta lui · DA'];
  const profiles = {};
  const instruction = h('h2');
  const tracking = h('p', { class: 'cal-face' });
  const status = h('p', { role: 'status' });
  const trial = h('p', { class: 'hint', role: 'status', hidden: true });
  const record = h('button', { class: 'btn btn-primary', onclick: capture }, 'Măsoară poziția');
  const open = h('button', { class: 'btn btn-primary', hidden: true, onclick: () => app.show('headAnswers') }, 'Deschide NU / DA');
  const restart = h('button', { class: 'btn btn-ghost', onclick: () => app.show('headCalibration') }, 'Reia calibrarea');
  let step = 0;
  let neutral;
  let batch = null;
  let seenAt = -Infinity;
  let probe;
  function draw() {
    instruction.textContent = steps[step] || 'Verifică ambele răspunsuri';
    record.hidden = step === steps.length;
    open.hidden = trial.hidden = step !== steps.length;
    restart.hidden = step === 0;
  }
  function capture() {
    if (app.paused || document.hidden || app.menu.isOpen) return;
    if (performance.now() - seenAt > 400) { status.textContent = 'Aștept să văd fața.'; return; }
    batch = [];
    record.disabled = true;
    status.textContent = 'Păstrează poziția o secundă.';
  }
  function interrupt() {
    if (batch) status.textContent = 'Măsurare întreruptă. Poți măsura din nou aceeași poziție.';
    batch = null;
    record.disabled = false;
    seenAt = -Infinity;
    probe?.reset();
  }
  function finish(values) {
    batch = null;
    record.disabled = false;
    if (step === 0) neutral = values;
    else {
      const direction = step === 1 ? 'left' : 'right';
      const sample = trainMovement(direction, neutral, values);
      if (!sample) {
        status.textContent = 'Mișcarea nu s-a deosebit clar de repaus. Repetă această poziție.';
        return;
      }
      profiles[direction] = sample;
      if (step === 2 && !validHeadPair(profiles)) {
        status.textContent = 'Ambele mișcări au fost în aceeași direcție. Repetă spre partea cu DA.';
        return;
      }
    }
    step++;
    status.textContent = 'Poziție măsurată.';
    if (step === steps.length) {
      if (!app.saveHeadPair(profiles)) status.textContent = 'Calibrarea este disponibilă doar în această sesiune.';
      probe = new MovementInput(headAnswerSettings(app.settings), profiles);
      trial.textContent = 'Probă · Revino la mijloc și încearcă fiecare direcție.';
    }
    draw();
  }
  const el = h('section', { class: 'screen write-settings' },
    h('h1', {}, 'Calibrare NU / DA'), h('p', {}, 'Ține telefonul în poziția obișnuită. Apasă când vezi poziția cerută.'),
    instruction, tracking, record, status, trial, open,
    h('div', { class: 'row' }, restart, h('button', { class: 'btn btn-ghost', onclick: () => app.startAssisted('answers') }, 'Folosește semnul din degete')));
  draw();
  document.addEventListener('visibilitychange', interrupt);
  return {
    el, onMenu: interrupt, onPause: interrupt,
    onFrame(f) {
      const seen = f.face && Number.isFinite(f.values?.nose);
      const gap = f.t - seenAt;
      seenAt = seen ? f.t : -Infinity;
      tracking.textContent = app.paused ? 'Pauză' : seen ? 'Fața se vede' : 'Aștept să văd fața';
      if (app.paused || app.menu.isOpen || document.hidden || !seen) { interrupt(); return; }
      if (batch) {
        if (gap > 400) { interrupt(); return; }
        batch.push({ t: f.t, values: f.values });
        if (f.t - batch[0].t >= 900) finish(batch.map(x => x.values));
      } else if (probe) {
        const answer = probe.update(f);
        if (answer) trial.textContent = 'Probă · ' + answer;
      }
    },
    unmount() { document.removeEventListener('visibilitychange', interrupt); },
  };
}
