import { h } from '../ui/dom.js';
import { drawPreview } from '../ui/preview.js';
import { showToast } from '../ui/toast.js';
import { GuidedMovementCalibration, validHeadPair, writingControls } from '../movements.js';

export const HEAD_FEATURES = [
  { label: 'DA/NU din cap', setup: 'headSetup', active: 'headAnswers', calibration: 'headCalibration' },
  { label: 'Expresii în două coloane', setup: 'phraseSetup', active: 'phraseBoard', calibration: 'phraseCalibration' },
  { label: 'Răspund la o întrebare', setup: 'conversationSetup', active: 'conversation', calibration: 'conversationCalibration' },
];

export function createHeadSetup(app, feature) {
  const simulation = app.started && app.simMode;
  const saved = validHeadPair(simulation ? app.headCals.sim : app.headCals.real);
  const start = target => app.start({ target, simulation });
  const use = h('button', { class: 'btn btn-primary', hidden: !saved, onclick: () => start(feature.active) }, 'Folosește calibrarea salvată');
  const calibrate = h('button', { class: saved ? 'btn' : 'btn btn-primary', onclick: () => start(feature.calibration) }, 'Calibrează');
  const simulate = h('button', { class: 'btn btn-ghost', hidden: simulation, onclick: () => app.setSimulation(true) }, 'Încearcă fără cameră');
  const status = h('p', { class: 'start-status', role: 'status' });
  const phrases = feature.active === 'phraseBoard';
  const el = h('section', { class: 'screen feature-home' }, h('h1', {}, feature.label),
    h('p', {}, feature.active === 'conversation' ? 'Însoțitorul scrie sau alege întrebarea. Întoarce capul spre replica dorită și revino la mijloc pentru a o rosti.'
      : phrases ? 'Întoarce capul spre coloana cu expresia dorită. Revino la mijloc între alegeri. Telefonul rostește expresia aleasă.'
      : 'Capul spre stânga alege NU. Capul spre dreapta alege DA.'),
    h('p', { class: 'muted' }, saved ? 'Poți folosi pozițiile capului salvate pe acest telefon.'
      : 'Ține telefonul în poziția obișnuită. Camera va măsura trei poziții ale capului.'), use, calibrate, status, simulate,
    phrases && h('button', { class: 'btn btn-ghost', onclick: () => app.openWritingSettings(true) }, 'Editează expresiile'));
  return { el, setStatus(text, error = false) {
    status.textContent = text;
    status.classList.toggle('error', error);
    use.disabled = calibrate.disabled = simulate.disabled = !!text && !error;
  } };
}

const instructions = {
  center: 'Stai nemișcat 3 secunde cu fața la ecran.',
  left: 'Întoarce capul spre stânga.',
  right: 'Întoarce capul spre dreapta.',
  up: 'Cu fața spre ecran, privește în sus.',
  down: 'Cu fața spre ecran, privește în jos.',
};

export function createGuidedCalibration(app, writing = false) {
  const head = app.headFeature();
  const bindings = writingControls(app.settings, app.simpleWriting).bindings;
  const guide = new GuidedMovementCalibration(writing ? ['left', 'right', 'up', 'down'].filter(id => bindings[id] !== 'off') : undefined);
  const step = h('div', { class: 'cal-step' });
  const instruction = h('h1', { class: 'guide-instruction', 'aria-live': 'polite' });
  const preview = h('canvas', { width: 280, height: 280, 'aria-hidden': 'true' });
  const direction = h('span', { class: 'guide-direction', 'aria-hidden': 'true' });
  const ring = h('div', { class: 'guide-ring', role: 'progressbar', 'aria-label': 'Poziție măsurată',
    'aria-valuemin': 0, 'aria-valuemax': 100 }, preview, direction);
  const status = h('p', { class: 'guide-status', role: 'status' });
  const cancel = () => {
    if (writing && app.writingCalibrated()) return app.show('write');
    if (!writing && validHeadPair(app.headPair())) return app.show(head.active);
    if (writing && app.writingKind === 'reply' && app.replyRound) return app.show('conversation');
    app.openWithoutCamera(writing ? app.writingSetup() : head.setup);
  };
  const el = h('section', { class: 'screen head-guide' }, step, instruction, ring, status,
    h('button', { class: 'btn btn-ghost', onclick: cancel }, 'Renunță'),
    writing && !app.simpleWriting && h('button', { class: 'btn btn-ghost', onclick: () => app.openWritingSettings() }, 'Reglează gesturile'));
  let spoken = null;
  let disposed = false;
  const blocked = () => app.paused || document.hidden || app.menu.isOpen;
  function draw() {
    const phase = guide.step;
    const center = phase === 'center';
    const seen = Number.isFinite(guide.last);
    if (instruction.textContent !== instructions[phase]) {
      step.textContent = 'Calibrare · ' + (guide.steps.indexOf(phase) + 1) + ' din ' + guide.steps.length;
      instruction.textContent = instructions[phase];
    }
    const cue = center ? String(Math.max(1, Math.ceil(3 * (1 - guide.progress)))) : { left: '←', right: '→', up: '↑', down: '↓' }[phase];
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
        const saved = writing ? app.saveWritingPoses(guide.pair) : app.saveHeadPair(guide.pair);
        app.show(writing ? 'write' : head.active);
        if (!saved || !app.simpleWriting) showToast(saved ? 'Calibrare terminată.' : 'Calibrare terminată pentru această sesiune.');
        return;
      }
      draw();
    },
  };
}
