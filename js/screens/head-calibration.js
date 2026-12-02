import { h } from '../ui/dom.js';
import { drawPreview } from '../ui/preview.js';
import { showToast } from '../ui/toast.js';
import { GuidedHeadCalibration, validHeadPair } from '../movements.js';

export function createHeadSetup(app) {
  const simulation = app.started && app.simMode;
  const saved = validHeadPair(simulation ? app.headCals.sim : app.headCals.real);
  const start = target => app.start({ target, simulation });
  const use = h('button', { class: 'btn btn-primary', hidden: !saved, onclick: () => start('headAnswers') }, 'Folosește calibrarea salvată');
  const calibrate = h('button', { class: saved ? 'btn' : 'btn btn-primary', onclick: () => start('headCalibration') }, 'Calibrează');
  const status = h('p', { class: 'start-status', role: 'status' });
  const el = h('section', { class: 'screen feature-home' }, h('h1', {}, 'DA/NU din cap'),
    h('p', {}, 'Capul spre stânga alege NU. Capul spre dreapta alege DA.'),
    h('p', { class: 'muted' }, 'Ține telefonul în poziția obișnuită. Camera va măsura trei poziții ale capului.'), use, calibrate, status);
  return { el, setStatus(text, error = false) {
    status.textContent = text;
    status.classList.toggle('error', error);
    use.disabled = calibrate.disabled = !!text && !error;
  } };
}

const instructions = {
  center: 'Stai nemișcat 3 secunde cu fața la ecran.',
  left: 'Întoarce capul spre stânga.',
  right: 'Întoarce capul spre dreapta.',
};

export function createHeadCalibration(app) {
  const guide = new GuidedHeadCalibration();
  const step = h('div', { class: 'cal-step' });
  const instruction = h('h1', { class: 'guide-instruction', 'aria-live': 'polite' });
  const preview = h('canvas', { width: 280, height: 280, 'aria-hidden': 'true' });
  const direction = h('span', { class: 'guide-direction', 'aria-hidden': 'true' });
  const ring = h('div', { class: 'guide-ring', role: 'progressbar', 'aria-label': 'Poziție măsurată',
    'aria-valuemin': 0, 'aria-valuemax': 100 }, preview, direction);
  const status = h('p', { class: 'guide-status', role: 'status' });
  const cancel = () => validHeadPair(app.headPair()) ? app.show('headAnswers') : app.startAssisted('headSetup');
  const el = h('section', { class: 'screen head-guide' }, step, instruction, ring, status,
    h('button', { class: 'btn btn-ghost', onclick: cancel }, 'Renunță'));
  let spoken = null;
  let disposed = false;
  const blocked = () => app.paused || document.hidden || app.menu.isOpen;
  function draw() {
    const phase = guide.step;
    const center = phase === 'center';
    const seen = Number.isFinite(guide.last);
    if (instruction.textContent !== instructions[phase]) {
      step.textContent = 'Calibrare · ' + (center ? '1' : phase === 'left' ? '2' : '3') + ' din 3';
      instruction.textContent = instructions[phase];
    }
    const cue = center ? String(Math.max(1, Math.ceil(3 * (1 - guide.progress)))) : phase === 'left' ? '←' : '→';
    if (direction.textContent !== cue) direction.textContent = cue;
    const percent = Math.round(100 * guide.progress);
    ring.style.setProperty('--progress', percent + '%');
    ring.setAttribute('aria-valuenow', String(percent));
    const text = blocked() ? 'Calibrare în pauză.' : !seen ? 'Aștept să văd fața.'
      : center || guide.progress > 0 ? 'Menține poziția.' : 'Ia-ți timpul necesar.';
    if (status.textContent !== text) status.textContent = text;
    if (app.settings.headSpeakGuidance && app.speech.localVoice && !blocked() && spoken !== phase) {
      spoken = phase;
      app.speech.say(instructions[phase], { localOnly: true });
    }
  }
  function interrupt() {
    guide.interrupt();
    spoken = null;
    app.speech.cancel();
    draw();
  }
  function stop() {
    disposed = true;
    clearInterval(watch);
    document.removeEventListener('visibilitychange', interrupt);
    app.speech.cancel();
  }
  const watch = setInterval(() => {
    if (Number.isFinite(guide.last) && performance.now() - guide.last > 400) {
      guide.interrupt();
      draw();
    }
  }, 200);
  document.addEventListener('visibilitychange', interrupt);
  draw();
  return {
    el, onMenu: interrupt, onPause: interrupt, onEscape: cancel, unmount: stop,
    onFrame(f) {
      if (disposed || blocked()) return;
      drawPreview(preview, app.pipeline, f, false);
      guide.update(f);
      if (guide.step === 'done') {
        const saved = app.saveHeadPair(guide.pair);
        app.show('headAnswers');
        showToast(saved ? 'Calibrare terminată.' : 'Calibrare terminată pentru această sesiune.');
        return;
      }
      draw();
    },
  };
}
