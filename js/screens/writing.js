import { h } from '../ui/dom.js';
import { showToast } from '../ui/toast.js';
import { load, save } from '../store.js';
import { SpellingBoard } from '../spelling.js';
import { MOVEMENTS, ACTIONS, activeMovements, MovementInput } from '../movements.js';
import { vocabulary } from './writing-settings.js';

export function createWritingScreen(app, assisted) {
  const draftKey = !assisted && app.simMode ? 'draftSim' : 'draft';
  const saved = load(draftKey, '');
  const s = app.settings;
  const board = new SpellingBoard(typeof saved === 'string' ? saved : '', vocabulary(s), s);
  const custom = !assisted && s.writeGesture === 'custom' ? new MovementInput(s, app.motionSamples()) : null;
  const instructions = custom ? activeMovements(s).map(id => MOVEMENTS[id] + ' → ' + ACTIONS[s.bindings[id]]).join(' · ') : '';
  const gaze = app.settings.writeGesture === 'gaze';
  const calibrated = assisted || app.writingCalibrated();
  const config = app.gestureConfig();
  const speed = Number(app.settings.scanMs) || 1500;
  const page = h('div', { class: 'write-page' });
  const focus = h('strong', { class: 'write-focus' });
  const next = h('div', { class: 'write-next', hidden: !s.showNext });
  const message = h('div', { class: 'write-message', role: 'status', 'aria-label': 'Mesajul meu' });
  const hint = h('p', { class: 'write-hint' });
  const card = h('button', { type: 'button', class: 'write-card', onclick: () => act('choose') }, page, focus);
  const advance = h('button', { class: 'btn', hidden: s.autoScan && !assisted, onclick: () => act('next') }, 'Următoarea opțiune');
  const shortcuts = [
    s.showPhrases && board.phrases.length > 0 && ['phrases', 'Expresii'],
    s.allowSpace && ['space', 'Spațiu'],
    s.allowDelete && ['delete', 'Șterge o literă'],
  ].filter(Boolean).map(([action, label]) => h('button', { class: 'btn btn-ghost', onclick: () => act(action) }, label));
  const pause = h('button', { class: 'btn btn-ghost', onclick: () => app.togglePauseManual() });
  const setup = h('button', { class: 'btn btn-ghost', onclick: () => app.openWritingSettings() }, 'Reglaje și expresii');
  const el = h('section', { class: 'screen writer' },
    h('h1', {}, 'Mesajul meu'), message, card, next, hint, h('div', { class: 'row' }, advance, pause, setup),
    assisted && h('div', { class: 'row' }, shortcuts));
  el.style.setProperty('--write-scale', s.fontPercent / 100);
  card.style.backgroundColor = s.focusColor;
  card.style.color = s.focusInk;

  let deadline = 0;
  let lastFrame = -Infinity;
  let face = false;
  let armed = false;
  let held = false;
  let disposed = false;
  let speaking = false;
  let narration = 0;
  let announced = false;
  let touching = false;
  const blocked = () => disposed || app.paused || app.menu.isOpen || document.hidden;
  const live = () => face && performance.now() - lastFrame < config.maxGapMs;
  const resetTime = () => { deadline = performance.now() + speed; };

  function resetInput() {
    armed = false;
    held = false;
    touching = false;
    resetTime();
  }

  function silence() {
    narration++;
    announced = false;
    speaking = false;
    app.speech.cancel();
  }

  function describe() {
    const option = board.current;
    page.textContent = board.page;
    focus.textContent = option.label;
    card.dataset.kind = option.action;
    const upcoming = board.items[(board.index + 1) % board.items.length];
    next.textContent = 'Urmează · ' + upcoming.label;
    message.textContent = board.text || '…';
    message.scrollTop = message.scrollHeight;
    announced = false;
    resetTime();
  }

  function updateStatus() {
    card.disabled = blocked();
    advance.disabled = blocked();
    if (assisted) for (const button of shortcuts) button.disabled = card.disabled;
    pause.textContent = app.paused ? 'Reia' : 'Pauză';
    let text;
    if (app.paused) text = 'Scrierea este în pauză.';
    else if (assisted) text = 'Însoțitorul atinge opțiunea când primește semnul convenit.';
    else if (!calibrated) text = 'Deschide Calibrare din meniu pentru gestul ales sau alege Scriere cu însoțitor.';
    else if (!live()) text = 'Aștept să văd fața.';
    else if (custom) text = instructions;
    else text = gaze ? 'Privește în sus pentru a alege, apoi revino la mijloc.' : 'Ține ochii închiși scurt pentru a alege.';
    if (hint.textContent !== text) hint.textContent = text;
  }

  function act(command) {
    if (command === 'pause') { app.togglePauseManual(); return; }
    if (blocked()) return;
    silence();
    const before = board.text;
    let action;
    if (command === 'next' || command === 'previous') board.next(command === 'next' ? 1 : -1);
    else action = command === 'choose' ? board.choose() : board.run(command);
    if (board.text !== before && !save(draftKey, board.text)) showToast('Mesajul poate fi păstrat doar până închizi aplicația.');
    resetInput();
    describe();
    if (action === 'speak') {
      const id = narration;
      speaking = true;
      app.speech.say(board.text.trim(), { localOnly: true }).then(ok => {
        if (id !== narration || disposed) return;
        speaking = false;
        resetTime();
        if (!ok) showToast('Vocea românească nu este disponibilă. Mesajul se vede pe ecran.');
      });
    } else if (s.playTick) app.sound.play('caught');
  }

  function tick() {
    updateStatus();
    if (blocked() || (!assisted && (!live() || !calibrated))) {
      resetInput();
      return;
    }
    if (held || touching || speaking || (!assisted && !armed)) return;
    if (app.settings.readOptions && app.speech.localVoice && !announced) {
      announced = true;
      speaking = true;
      const id = ++narration;
      app.speech.say(board.current.label, { localOnly: true }).finally(() => {
        if (id !== narration || disposed) return;
        speaking = false;
        resetTime();
      });
      return;
    }
    if (s.autoScan && performance.now() >= deadline) {
      board.next();
      describe();
    }
  }

  function suspend() {
    custom?.reset();
    resetInput();
    silence();
    updateStatus();
  }

  card.addEventListener('pointerdown', () => { touching = true; });
  const release = () => { touching = false; resetTime(); };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  document.addEventListener('visibilitychange', suspend);
  describe();
  updateStatus();
  const timer = setInterval(tick, 80);

  return {
    el, onPause: suspend, onMenu: suspend,
    onFrame(f) {
      if (assisted) return;
      if (f.t - lastFrame >= config.maxGapMs) resetInput();
      lastFrame = f.t;
      face = !!f.face;
      if (custom) {
        if (!calibrated || app.menu.isOpen || document.hidden) { custom.reset(); resetInput(); return; }
        const command = custom.update(f);
        if (command && (!app.paused || command === 'pause')) act(command);
        if (!armed && custom.ready) resetTime();
        armed = custom.ready;
        held = !!custom.held;
        return;
      }
      if (!face || blocked()) { resetInput(); return; }
      if (f.gesture.phase === 'open' && (!gaze || (Number.isFinite(f.up) && f.up < config.upDownThr))) {
        if (!armed || held) resetTime();
        armed = true;
        held = false;
      }
    },
    onGesture(type) {
      if (assisted || custom || !calibrated || blocked() || !live() || !armed) return;
      if (type === (gaze ? 'upStart' : 'closeStart')) held = true;
      else if (held && type === (gaze ? 'back' : 'select')) act('choose');
    },
    unmount() {
      disposed = true;
      clearInterval(timer);
      silence();
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      document.removeEventListener('visibilitychange', suspend);
    },
  };
}
