import { h, showHold } from '../ui/dom.js';
import { showToast } from '../ui/toast.js';
import { readDraft, saveDraft } from '../store.js';
import { SpellingBoard, PersonalMessageBoard } from '../spelling.js';
import { MOVEMENTS, ACTIONS, activeMovements, MovementInput, writingControls } from '../movements.js';
import { vocabulary } from './writing-settings.js';
import { ideaMatches, QUESTIONS } from '../conversation.js';
import { beginMeasure, finishMeasure, reviseMeasure } from './measurements.js';

export function createWritingScreen(app) {
  const replying = app.writingKind === 'reply' && app.replyRound;
  const ideas = app.writingKind === 'idea';
  const personal = app.writingKind === 'personal';
  const draftKey = (personal ? 'personalDraft' : ideas ? 'ideaDraft' : 'draft') + (app.simMode ? 'Sim' : '');
  const { text: draft, temporary } = replying ? { text: replying.draft } : readDraft(draftKey);
  const s = { ...writingControls(app.settings), returnToReplies: !!replying };
  const phrases = vocabulary(s);
  const suggestions = [...phrases, ...(s.questionLibrary ?? QUESTIONS).flatMap(q => q.replies)];
  const board = personal ? new PersonalMessageBoard(draft, phrases, s)
    : new SpellingBoard(draft, phrases, s, ideas || replying ? prefix => ideaMatches(prefix, suggestions) : null);
  const kind = personal ? 'personal' : ideas ? 'idea' : 'free';
  let trial = replying ? replying.trial : !board.waiting && !board.text ? beginMeasure(app, kind) : null;
  const custom = ['custom', 'headEyes'].includes(s.writeGesture) ? new MovementInput(s, app.writingSamples()) : null;
  const directions = { left: '←', right: '→', up: '↑', down: '↓', blink: '◉' };
  const instructions = h('div', { class: 'write-gestures', hidden: true },
    custom && Object.keys(directions).filter(id => s.bindings[id] !== 'off').map(id =>
      h('span', {}, h('b', { role: 'img', 'aria-label': MOVEMENTS[id] }, directions[id]), ACTIONS[s.bindings[id]])));
  const gaze = app.settings.writeGesture === 'gaze';
  const chooseGesture = custom ? activeMovements(s).filter(id => s.bindings[id] === 'choose').map(id => MOVEMENTS[id]).join(' sau ')
    : gaze ? 'Privire în sus' : 'Închidere a ochilor';
  const calibrated = app.writingCalibrated();
  const config = app.gestureConfig();
  const speed = Number(app.settings.scanMs) || 1500;
  const page = h('div', { class: 'write-page' });
  const focus = h('strong', { class: 'write-focus' });
  const next = h('div', { class: 'write-next', hidden: !s.showNext });
  const message = h('div', { class: 'write-message', role: 'status', 'aria-label': 'Mesajul meu' });
  const hint = h('p', { class: 'write-hint' });
  const card = h('div', { class: 'write-card' }, page, focus);
  const pause = h('button', { class: 'btn btn-ghost', onclick: () => app.togglePauseManual() });
  const setup = h('button', { class: 'btn btn-ghost', onclick: () => app.openWritingSettings() }, 'Reglaje și expresii');
  const unsaved = h('p', { class: 'warn-item', role: 'status', hidden: !temporary },
    'Ciorna nu s-a salvat pe dispozitiv. Modificările se pierd dacă închizi sau reîncarci pagina.');
  const el = h('section', { class: 'screen writer' },
    h('h1', {}, replying ? replying.question : personal ? 'Spun ce gândesc' : ideas ? 'Pornesc de la o idee' : 'Mesajul meu'),
    message, card, next, hint, instructions, unsaved, h('div', { class: 'row' }, pause, setup));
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
  const blocked = () => disposed || app.paused || app.menu.isOpen || document.hidden;
  const live = () => face && performance.now() - lastFrame < config.maxGapMs;
  const resetTime = () => { deadline = performance.now() + speed; };

  function resetInput() {
    armed = false;
    held = false;
    showHold(card, 0);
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
    page.textContent = (ideas || replying) && board.page === 'Alege litera' ? 'Inițială, literă sau sugestie' : board.page;
    focus.textContent = option.label;
    card.dataset.kind = option.action;
    const upcoming = board.items[(board.index + 1) % board.items.length];
    const previous = board.items[(board.index + board.items.length - 1) % board.items.length];
    next.textContent = s.writeGesture === 'headEyes' ? '‹ ' + previous.label + '　·　' + upcoming.label + ' ›' : 'Urmează · ' + upcoming.label;
    next.hidden = !s.showNext || !!board.waiting;
    message.hidden = !!board.waiting;
    message.textContent = board.waiting ? '' : board.text || '…';
    message.scrollTop = message.scrollHeight;
    announced = false;
    resetTime();
  }

  function updateStatus() {
    pause.textContent = app.paused ? 'Reia' : 'Pauză';
    let text;
    if (app.paused) text = 'Scrierea este în pauză.';
    else if (!calibrated) text = 'Deschide Calibrare din meniu pentru gesturile alese.';
    else if (!live()) text = 'Aștept să văd fața.';
    else if (custom && !custom.ready) text = 'Revino la mijloc pentru următorul gest.';
    else if (custom?.held && (!board.waiting || s.bindings[custom.held] === 'choose')) text = 'Menține poziția · ' + ACTIONS[s.bindings[custom.held]];
    else if (board.waiting) text = chooseGesture + ' pentru a începe.';
    else if (custom) text = '';
    else text = gaze ? 'Privește în sus pentru a alege, apoi revino la mijloc.' : 'Ține ochii închiși scurt pentru a alege.';
    instructions.hidden = !!text;
    if (hint.textContent !== text) hint.textContent = text;
  }

  function act(command) {
    if (command === 'pause') { app.togglePauseManual(); return; }
    if (blocked()) return;
    if (board.waiting && command !== 'choose') return;
    silence();
    const before = board.text;
    let action;
    if (command === 'next' || command === 'previous') board.next(command === 'next' ? 1 : -1);
    else action = command === 'choose' ? board.choose() : board.run(command);
    if (action === 'replies' && replying) { app.show('conversation'); return; }
    if (action === 'begin' && !board.text) trial = beginMeasure(app, kind);
    if (action === 'wait') trial = null;
    if (board.text !== before) {
      if (replying) replying.draft = board.text;
      else {
        unsaved.hidden = saveDraft(draftKey, board.text);
        if (action === 'clear' || (!trial && !board.text)) trial = beginMeasure(app, kind);
        else reviseMeasure(trial);
      }
    }
    resetInput();
    describe();
    if (action === 'speak') {
      finishMeasure(trial, board.text);
      if (replying) {
        replying.selected = board.text.trim();
        replying.speakOnReturn = true;
        app.show('conversation');
        return;
      }
      const id = narration;
      speaking = true;
      app.speech.say(board.text.trim(), { localOnly: true }).then(ok => {
        if (id !== narration || disposed) return;
        speaking = false;
        resetTime();
        if (!ok) showToast('Vocea românească nu este disponibilă. Mesajul se vede pe ecran.');
      });
    } else if (s.playTick) app.sound.play(action === 'begin' ? 'done' : 'caught');
  }

  function tick() {
    updateStatus();
    if (blocked() || !live() || !calibrated) {
      resetInput();
      return;
    }
    if (board.waiting || held || speaking || !armed) return;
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

  document.addEventListener('visibilitychange', suspend);
  describe();
  updateStatus();
  const timer = setInterval(tick, 80);

  return {
    el, onPause: suspend, onMenu: suspend,
    onFrame(f) {
      if (f.t - lastFrame >= config.maxGapMs) resetInput();
      lastFrame = f.t;
      face = !!f.face;
      if (custom) {
        if (!calibrated || app.menu.isOpen || document.hidden) { custom.reset(); resetInput(); return; }
        const command = custom.update(f);
        const supported = !board.waiting || s.bindings[custom.held] === 'choose';
        showHold(card, !app.paused && supported ? custom.progress : 0);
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
      if (custom || !calibrated || blocked() || !live() || !armed) return;
      if (type === (gaze ? 'upStart' : 'closeStart')) held = true;
      else if (held && type === (gaze ? 'back' : 'select')) act('choose');
    },
    unmount() {
      disposed = true;
      clearInterval(timer);
      silence();
      document.removeEventListener('visibilitychange', suspend);
    },
  };
}
