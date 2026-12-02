import { h, fmtNum } from '../ui/dom.js';
import { phraseList } from '../spelling.js';
import { QUESTIONS, questionReplies, ReplyInput } from '../conversation.js';
import { beginMeasure, finishMeasure, reviseMeasure } from './measurements.js';

export function createConversationScreen(app) {
  const s = app.settings;
  const input = new ReplyInput(s, app.headPair());
  const el = h('section', { class: 'screen phrase-board conversation' });
  el.style.setProperty('--phrase-scale', s.fontPercent / 100);
  el.style.setProperty('--phrase-focus', s.focusColor);
  el.style.setProperty('--phrase-ink', s.focusInk);
  let round = app.replyRound;
  let hint, sides, context, result, voice, legend, generation = 0;
  const button = (label, fn) => h('button', { type: 'button', class: 'btn btn-ghost', onclick: fn }, label);
  function interrupt() {
    generation++;
    app.speech.cancel();
    input.reset();
    sides?.forEach(side => side.classList.remove('holding'));
    if (hint) hint.textContent = app.paused ? 'Pauză.' : 'Revino cu fața spre ecran.';
  }
  function editor() {
    interrupt();
    round = app.replyRound = null;
    hint = null;
    const picker = h('select', { id: 'question-list' });
    const question = h('textarea', { rows: 2, required: true, id: 'question-text' });
    const replies = h('textarea', { rows: 5, id: 'reply-text' });
    const topics = h('input', { type: 'text', id: 'reply-keywords' });
    const saveButton = button('Salvează întrebarea nouă', () => saveEntry());
    const note = h('p', { role: 'status' });
    const form = h('form', { class: 'write-settings' });
    const entries = () => s.questionLibrary ?? QUESTIONS;
    function list(index) {
      picker.replaceChildren(h('option', { value: '' }, 'Întrebare nouă…'), ...entries().map((entry, i) =>
        h('option', { value: i }, entry.question)));
      picker.value = index;
    }
    function loadEntry() {
      const entry = picker.value === '' ? null : entries()[Number(picker.value)];
      question.value = entry?.question || '';
      topics.value = entry?.keywords || '';
      replies.value = entry?.replies.join('\n') || '';
      saveButton.textContent = entry ? 'Actualizează întrebarea selectată' : 'Salvează întrebarea nouă';
      note.textContent = '';
    }
    function read() {
      const q = question.value.trim();
      if (!q) { question.focus(); note.textContent = 'Scrie sau alege o întrebare.'; return; }
      const items = phraseList(replies.value.split(/\r?\n/));
      return { question: q, keywords: topics.value.trim(), replies: items.length ? items : questionReplies(q, entries()) };
    }
    list(entries().length ? '0' : '');
    loadEntry();
    picker.addEventListener('change', loadEntry);
    // O întrebare rescrisă primește propriile sugestii, inclusiv după alegerea unui exemplu.
    let manualReplies = false;
    picker.addEventListener('change', () => { manualReplies = false; });
    replies.addEventListener('input', () => { manualReplies = true; });
    question.addEventListener('input', () => {
      if (!manualReplies) replies.value = question.value.trim() ? questionReplies(question.value, entries()).join('\n') : '';
    });
    const saveEntry = () => {
      const entry = read();
      if (!entry) return;
      const updated = [...entries()];
      let index = picker.value === '' ? -1 : Number(picker.value);
      if (index < 0) index = updated.findIndex(q => q.question.toLocaleLowerCase('ro') === entry.question.toLocaleLowerCase('ro'));
      if (index < 0) index = updated.length;
      updated[index] = entry;
      s.questionLibrary = updated;
      list(String(index));
      saveButton.textContent = 'Actualizează întrebarea selectată';
      note.textContent = app.saveSettings() ? 'Întrebarea și replicile sunt salvate pe telefon.' : 'Disponibile pentru această sesiune.';
    };
    form.append(h('h1', {}, 'Răspund la o întrebare'),
      h('label', { for: picker.id }, 'Întrebări salvate'), picker,
      h('label', { for: question.id }, 'Întrebarea însoțitorului'), question,
      h('button', { class: 'btn btn-primary', type: 'submit' }, 'Arată replicile'),
      h('details', { class: 'ts-box' }, h('summary', {}, 'Personalizează întrebarea și replicile'),
        h('label', { for: replies.id }, 'Replici, câte una pe rând'), replies,
        h('label', { for: topics.id }, 'Cuvinte asociate, separate prin virgulă'), topics,
        saveButton,
        button('Elimină din listă', () => {
          if (picker.value === '') return;
          if (!window.confirm('Elimini din listă întrebarea „' + entries()[Number(picker.value)].question + '”?')) return;
          s.questionLibrary = entries().filter((_, i) => i !== Number(picker.value));
          list(''); loadEntry(); manualReplies = false;
          note.textContent = app.saveSettings() ? 'Întrebarea a fost eliminată.' : 'Modificare pentru această sesiune.';
        })), note);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const entry = read();
      if (!entry || app.paused) return;
      round = app.replyRound = { ...entry, offset: 0, selected: '', draft: '', trial: beginMeasure(app, 'reply') };
      board();
    });
    el.replaceChildren(form);
  }
  function board() {
    interrupt();
    context = h('h1', {}, round.question);
    result = h('p', { class: 'phrase-result', role: 'status' });
    sides = ['← Stânga', 'Dreapta →'].map(label => h('section', { class: 'phrase-column' },
      h('h2', {}, label), h('p', { class: 'reply-option' })));
    legend = h('p', { class: 'phrase-hint' });
    hint = h('p', { role: 'status', class: 'phrase-hint' }, 'Revino cu fața spre ecran.');
    voice = h('p', { class: 'start-status', role: 'status' });
    el.replaceChildren(context, result, h('div', { class: 'phrase-columns' }, ...sides), hint, legend, voice,
      button('Întrebare nouă', editor));
    draw();
  }
  function draw() {
    const labels = round.selected ? ['Schimb răspunsul', 'Repetă'] : round.offset === round.replies.length
      ? ['Primele replici', 'Scriu eu'] : round.replies.slice(round.offset, round.offset + 2);
    sides.forEach((side, i) => { side.lastChild.textContent = labels[i] || '—'; });
    result.textContent = round.selected;
    result.hidden = !round.selected;
    legend.textContent = 'Ține capul încă ' + fmtNum(s.replyExtraMs / 1000, 1) +
      ' s la stânga pentru alte variante sau la dreapta pentru a scrie tu.';
  }
  function speak(text) {
    const id = ++generation;
    voice.textContent = '';
    app.speech.say(text, { localOnly: true }).then(ok => {
      if (!ok && generation === id) voice.textContent = 'Răspunsul se vede pe ecran. Verifică vocea românească a telefonului.';
    });
  }
  function choose(action) {
    if (!round.selected && round.offset === round.replies.length && action === 'right') action = 'write';
    if (!round.selected && round.offset === round.replies.length && action === 'left') action = 'more';
    sides.forEach(side => side.classList.remove('holding'));
    if (action === 'more' || action === 'write' || (round.selected && action === 'left')) {
      interrupt();
      reviseMeasure(round.trial);
      round.selected = '';
      if (action === 'write') {
        app.writingKind = 'reply';
        app.show(app.writingDestination());
        return;
      }
      round.offset = action === 'more' && round.offset < round.replies.length ? Math.min(round.offset + 2, round.replies.length) : 0;
    } else {
      const reply = round.selected || round.replies[round.offset + (action === 'left' ? 0 : 1)];
      if (!reply) return;
      round.selected = reply;
      finishMeasure(round.trial, reply);
      speak(reply);
    }
    if (s.playTick) app.sound.play('caught');
    draw();
  }
  if (round) {
    board();
    if (round.speakOnReturn) { round.speakOnReturn = false; speak(round.selected); }
  } else editor();
  document.addEventListener('visibilitychange', interrupt);
  return { el, onMenu: interrupt, onPause: interrupt, onFrame(frame) {
    if (!round || app.menu.isOpen || app.paused || document.hidden) return;
    const action = input.update(frame);
    if (action) { choose(action); return; }
    sides.forEach((side, i) => side.classList.toggle('holding', input.pending === (i ? 'right' : 'left')));
    const text = !frame.face ? 'Aștept să văd fața.' : input.pending
      ? 'Revino la mijloc pentru alegere sau menține poziția pentru comanda lungă.'
      : input.input.ready ? 'Întoarce capul spre replica dorită, apoi revino la mijloc.' : 'Revino cu fața spre ecran.';
    if (hint.textContent !== text) hint.textContent = text;
  }, unmount() { document.removeEventListener('visibilitychange', interrupt); interrupt(); } };
}
