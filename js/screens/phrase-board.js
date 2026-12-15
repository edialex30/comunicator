import { h, showHold } from '../ui/dom.js';
import { MovementInput, headAnswerSettings } from '../movements.js';
import { vocabulary } from './writing-settings.js';

export class PhraseBoard {
  constructor(phrases, pageSize) {
    this.phrases = phrases;
    this.pageSize = pageSize;
    this.openPage(0);
  }

  openPage(start) {
    this.selected = '';
    const paged = this.phrases.length > this.pageSize;
    const count = paged ? this.pageSize - 1 : this.pageSize;
    this.choices = this.phrases.slice(start, start + count).map(label => ({ label, action: 'say' }));
    if (paged) {
      const next = start + count;
      this.choices.push(next < this.phrases.length
        ? { label: 'Alte expresii', action: 'page', start: next }
        : { label: 'Prima pagină', action: 'page', start: 0 });
    }
  }

  columns() {
    const middle = Math.ceil(this.choices.length / 2);
    return [this.choices.slice(0, middle), this.choices.slice(middle)];
  }

  choose(direction) {
    const column = this.columns()[direction === 'left' ? 0 : 1];
    if (!column.length) return;
    if (column.length > 1) {
      this.choices = column;
      return;
    }
    const choice = column[0];
    if (choice.action === 'page') return this.openPage(choice.start);
    if (choice.action === 'repeat') return this.selected;
    this.selected = choice.label;
    this.choices = [
      { label: 'Altă expresie', action: 'page', start: 0 },
      { label: 'Repetă', action: 'repeat' },
    ];
    return this.selected;
  }
}

export function createPhraseScreen(app) {
  const s = app.settings;
  const board = new PhraseBoard(vocabulary(s), s.phrasePageSize);
  const input = new MovementInput(headAnswerSettings(s, 'left', 'right'), app.headPair());
  const result = h('p', { class: 'phrase-result', role: 'status' });
  const lists = ['Stânga', 'Dreapta'].map(label => h('ul', { 'aria-label': label }));
  const columns = h('div', { class: 'phrase-columns' }, ...lists.map((list, i) => h('section', { class: 'phrase-column' },
    h('h2', {}, i ? 'Dreapta →' : '← Stânga'), list)));
  const hint = h('p', { class: 'phrase-hint', role: 'status' });
  const voiceStatus = h('p', { class: 'start-status', role: 'status' });
  const reset = h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => {
    interrupt(); board.openPage(0); draw();
  } }, 'De la început');
  const el = h('section', { class: 'screen phrase-board' }, h('h1', {}, 'Expresii în două coloane'), result, columns, hint, voiceStatus,
    h('div', { class: 'row' }, reset,
      h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => app.openWritingSettings(true) }, 'Editează expresiile')));
  el.style.setProperty('--phrase-scale', s.fontPercent / 100);
  el.style.setProperty('--phrase-focus', s.focusColor);
  el.style.setProperty('--phrase-ink', s.focusInk);
  let generation = 0;
  function draw() {
    const sides = board.columns();
    sides.forEach((side, i) => {
      lists[i].replaceChildren(...side.map(item => h('li', { class: item.action === 'say' ? '' : 'phrase-command' }, item.label)));
      lists[i].parentElement.classList.toggle('empty', !side.length);
    });
    result.textContent = board.selected;
    result.hidden = !board.selected;
    columns.hidden = reset.hidden = !board.phrases.length;
  }
  function updateHint(visible) {
    showHold(lists[0].parentElement, input.held === 'left' ? input.progress : 0);
    showHold(lists[1].parentElement, input.held === 'right' ? input.progress : 0);
    const message = !board.phrases.length ? 'Adaugă cel puțin o expresie pentru a începe.'
      : app.paused ? 'Pauză.' : !visible ? 'Aștept să văd fața.'
      : !input.ready ? 'Revino cu fața spre ecran.'
      : board.choices.length === 1 && input.held !== 'left' ? 'Întoarce capul spre stânga.'
      : input.held ? 'Menține poziția pentru a confirma.' : 'Întoarce capul spre coloana dorită.';
    if (hint.textContent !== message) hint.textContent = message;
  }
  function interrupt() {
    input.reset();
    generation++;
    app.speech.cancel();
    voiceStatus.textContent = '';
    updateHint(false);
  }
  document.addEventListener('visibilitychange', interrupt);
  draw();
  updateHint(false);
  return {
    el, onPause: interrupt, onMenu: interrupt,
    onFrame(frame) {
      if (app.paused || document.hidden || app.menu.isOpen || !board.phrases.length) return;
      const direction = input.update(frame);
      updateHint(frame.face);
      if (!direction || (direction === 'right' && board.choices.length === 1)) return;
      const id = ++generation;
      app.speech.cancel();
      voiceStatus.textContent = '';
      const phrase = board.choose(direction);
      draw();
      if (s.playTick) app.sound.play('caught');
      if (phrase) app.speech.say(phrase, { localOnly: true }).then(ok => {
        if (!ok && generation === id) voiceStatus.textContent = 'Expresia se vede pe ecran. Verifică vocea românească a telefonului.';
      });
    },
    unmount() { document.removeEventListener('visibilitychange', interrupt); interrupt(); },
  };
}
