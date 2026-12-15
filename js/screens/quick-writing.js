import { h, showHold } from '../ui/dom.js';
import { readDraft, saveDraft } from '../store.js';
import { ARROWS, DIRECTIONS, DirectionInput, QuickBoard, WordIndex } from '../quick-writing.js';
import { vocabulary } from './writing-settings.js';
import { beginMeasure, finishMeasure, reviseMeasure } from './measurements.js';

const labels = ['↑ Ochi', '← Cap', 'Cap →', '↓ Ochi'];
const pages = { menu: 'Comenzi', tools: 'Alte comenzi', confirm: 'Ștergi mesajul?',
  variants: 'Alege o variantă', group: 'Alege grupul', letter: 'Alege litera', rest: 'Odihnă' };

export async function loadQuickWords() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(new URL('../../vendor/ro/words.txt', import.meta.url), { signal: controller.signal });
    if (response.ok) return (await response.text()).trim().split(/\s+/u);
  } catch {
    // Rămân disponibile cuvintele uzuale, expresiile și scrierea exactă.
  } finally {
    clearTimeout(timeout);
  }
  return [];
}

export function createQuickWritingScreen(app) {
  const settings = app.settings;
  const draftKey = app.simMode ? 'quickDraftSim' : 'quickDraft';
  const draft = readDraft(draftKey);
  const index = new WordIndex(settings, vocabulary(settings), app.quickWords || []);
  const board = new QuickBoard(draft.text, index, settings.personalSymbols);
  const motion = new DirectionInput(settings, app.writingSamples());
  const message = h('div', { class: 'quick-message', role: 'status' });
  const title = h('h1', {});
  const hint = h('div', { class: 'quick-hint' });
  const result = h('div', { class: 'quick-result', 'aria-live': 'polite' });
  const unsaved = h('div', { class: 'warn-item', hidden: !draft.temporary }, 'Mesaj păstrat doar până la reîncărcare.');
  const keys = DIRECTIONS.map((direction, i) => {
    const key = h(app.simMode ? 'button' : 'div', { class: 'quick-key', dataset: { direction } },
      h('span', {}, labels[i]), h('strong'), h('small'));
    if (app.simMode) {
      const release = () => { app.simulator[direction] = false; };
      key.addEventListener('pointerdown', e => {
        e.preventDefault();
        key.setPointerCapture(e.pointerId);
        app.simulator[direction] = true;
      });
      for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) key.addEventListener(event, release);
      key.addEventListener('contextmenu', e => e.preventDefault());
    }
    return key;
  });
  const el = h('section', { class: 'quick' }, title, message, h('div', { class: 'quick-info' }, unsaved, result),
    h('div', { class: 'quick-pad' }, keys), hint);
  el.style.setProperty('--scale', settings.fontPercent / 100);
  el.style.setProperty('--focus', settings.focusColor);
  el.style.setProperty('--ink', settings.focusInk);
  let trial = draft.text ? null : beginMeasure(app, 'quick');
  let speechId = 0;
  let feedback = '';

  function draw() {
    const keyboard = board.screen === 'keyboard';
    const prediction = keyboard && board.code;
    title.textContent = board.literal ? 'Litere' : 'Scriere rapidă';
    message.textContent = board.text || 'Mesajul tău';
    message.classList.toggle('empty', !board.text);
    message.scrollTop = message.scrollHeight;
    const code = [...board.code.slice(-10)].map(n => ARROWS[n]).join(' ');
    const word = board.matches[0];
    if (prediction) {
      result.replaceChildren(h('span', {}, 'Sugestie  ' + (board.code.length > 10 ? '… ' : '') + code),
        h('strong', {}, word || 'Fără sugestii'));
      if (settings.showNext && board.matches.length > 1) {
        result.append(h('small', {}, '→  ' + board.matches.slice(1, 3).join('  ·  ')));
      }
    } else {
      result.replaceChildren(h('strong', {}, pages[board.screen] || (board.literal ? 'Alege grupul literei' :
        app.simMode ? 'Ține apăsată o direcție' : 'Alege direcția literei')));
    }
    result.classList.toggle('prediction', !!prediction);
    keys.forEach((key, i) => {
      const item = board.items[i];
      const hold = board.holds[i];
      const [, main, detail] = key.children;
      key.classList.toggle('blank', !item && !hold);
      key.classList.toggle('letters', keyboard);
      key.classList.toggle('phrase', (item?.label.length || 0) > 10);
      const short = item?.label || '';
      main.textContent = keyboard ? [...short].join(' ') : short || hold?.label || '';
      detail.textContent = item !== hold && hold ? (item ? 'Ține · ' + hold.label : 'Ține') : '';
    });
  }

  function act({ direction, long }) {
    const before = board.text;
    const action = board.act(direction, long);
    feedback = '';
    if (before !== board.text) {
      unsaved.hidden = saveDraft(draftKey, board.text);
      if (action === 'clear' || (!trial && !board.text)) trial = beginMeasure(app, 'quick');
      else reviseMeasure(trial);
    }
    if (action === 'speak') {
      finishMeasure(trial, board.text);
      const id = ++speechId;
      feedback = 'Rostesc mesajul…';
      app.speech.say(board.text.trim(), { localOnly: true }).then(ok => {
        if (speechId === id) feedback = ok ? '' : 'Vocea locală în română nu este disponibilă.';
      });
    }
    draw();
  }

  const blocked = () => app.paused || document.hidden || app.menu.isOpen;
  function instruction(input, i) {
    if (app.paused) return 'Pauză';
    if (!Number.isFinite(input.last)) return 'Aștept o poziție stabilă';
    if (motion.pending) {
      const hold = board.holds[i];
      return hold && hold !== board.items[i] ? 'Revino la mijloc sau ține pentru „' + hold.label + '”' : 'Revino la mijloc';
    }
    if (!input.ready) return 'Revino la mijloc';
    if (feedback) return feedback;
    if (board.screen === 'rest') return 'Ține privirea în sus pentru a relua';
    if (board.screen !== 'keyboard') return 'Alege o direcție';
    if (board.code) return board.matches.length ? 'Continuă sau ține ↑ pentru a alege' : 'Ține ↑ pentru litere sau ← pentru a corecta';
    if (!app.quickWords?.length) return 'Dicționar restrâns · poți scrie și în modul Litere';
    if (app.simMode) return settings.playTick ? 'Eliberează la primul sunet sau ține pentru comandă' : 'Eliberează când se schimbă culoarea sau ține pentru comandă';
    return 'Revino la mijloc după fiecare gest';
  }

  function progress() {
    const input = motion.input;
    const active = motion.pending || input.held;
    const i = DIRECTIONS.indexOf(active);
    keys.forEach((key, k) => {
      key.classList.toggle('active', k === i);
      key.classList.toggle('ready', k === i && !!motion.pending);
      showHold(key, k !== i ? 0 : motion.pending ? motion.extra : input.progress);
    });
    const text = instruction(input, i);
    if (hint.textContent !== text) hint.textContent = text;
  }

  function interrupt() {
    motion.reset();
    speechId++;
    feedback = '';
    app.speech.cancel();
    progress();
  }
  const watch = setInterval(() => {
    if (Number.isFinite(motion.input.last) && performance.now() - motion.input.last > 400) {
      motion.reset();
      progress();
    }
  }, 200);
  document.addEventListener('visibilitychange', interrupt);
  draw();
  return {
    el, onMenu: interrupt, onPause: interrupt,
    unmount() {
      clearInterval(watch);
      document.removeEventListener('visibilitychange', interrupt);
      app.simulator.release();
      interrupt();
    },
    onFrame(frame) {
      if (blocked()) return;
      const previous = motion.pending;
      const command = motion.update(frame);
      if (settings.playTick && !previous && motion.pending && board.screen !== 'rest') app.sound.play('chained');
      if (command) {
        if (board.screen === 'rest' && (!command.long || command.direction !== 'up')) return;
        if (command.long && settings.playTick) app.sound.play('caught');
        act(command);
      }
      progress();
    },
  };
}
