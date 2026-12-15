import { DEFAULT_SETTINGS } from '../config.js';
import { ARROWS, shortcut } from '../quick-writing.js';
import { MOVEMENTS, ACTIONS } from '../movements.js';
import { SECTIONS, DEFAULT_PHRASES, phraseList } from '../spelling.js';
import { load, save } from '../store.js';
import { h } from '../ui/dom.js';
import { showToast } from '../ui/toast.js';

export function vocabulary(settings) {
  const saved = settings.phrases ?? load('phrases', DEFAULT_PHRASES);
  return Array.isArray(saved) ? phraseList(saved.filter(p => typeof p === 'string')) : [...DEFAULT_PHRASES];
}

export function createWritingSettings(app) {
  const form = h('form', { class: 'screen write-settings' });
  const status = h('p', { role: 'status' });
  const phrases = h('textarea', { rows: 6, value: vocabulary(app.settings).join('\n') });
  const starters = h('textarea', { rows: 6, value: app.settings.sentenceStarters.join('\n') });
  const controls = new Map();
  const section = (title, ...children) => h('details', { class: 'ts-box' }, h('summary', {}, title), ...children);
  const shortcuts = h('div', { class: 'shortcut-list' });
  const preview = section('Gesturile expresiilor mele', shortcuts);
  function drawShortcuts() {
    if (!preview.open) return;
    const lines = phraseList(phrases.value.split(/\r?\n/));
    const rows = lines.filter(shortcut).map(line => h('p', {}, line,
      h('strong', {}, [...shortcut(line)].map(d => ARROWS[d]).join(' '))));
    shortcuts.replaceChildren(...rows, h('p', { class: 'muted' }, rows.length ?
      'Verifică sugestia și ține ↑ pentru a o alege. Pentru alte variante, ține →.' :
      'Adaugă o expresie de cel puțin două cuvinte pentru a vedea gesturile.'));
  }
  preview.addEventListener('toggle', drawShortcuts);
  phrases.addEventListener('input', drawShortcuts);
  let fieldCount = 0;
  const label = (name, control) => {
    control.id = 'writing-field-' + ++fieldCount;
    return h('div', { class: 'setting-field' }, h('label', { for: control.id }, name), control);
  };
  function field(key, title, type, choices) {
    let node;
    if (type === 'select') {
      node = h('select', {}, ...Object.entries(choices).map(([v, display]) => h('option', { value: v }, display)));
    } else {
      node = h('input', { type, required: type === 'number', ...choices });
    }
    controls.set(key, node);
    return type === 'checkbox' ? h('label', { class: 'check' }, node, title) : label(title, node);
  }
  const numeric = (key, title, min, max, step = 1) => field(key, title, 'number', { min, max, step });
  const check = (key, title) => field(key, title, 'checkbox');
  const groups = h('textarea', { rows: 5, required: true });
  const dictionary = h('textarea', { rows: 4 });
  const orderBox = h('div', { class: 'section-order' });
  let order;
  function drawOrder() {
    const move = (from, to) => {
      [order[from], order[to]] = [order[to], order[from]];
      drawOrder();
    };
    orderBox.replaceChildren(...order.map((key, i) => h('div', {},
      h('span', {}, SECTIONS[key]),
      h('button', { type: 'button', class: 'btn-mini', disabled: i === 0, 'aria-label': 'Mai sus · ' + SECTIONS[key], onclick: () => move(i, i - 1) }, '↑'),
      h('button', { type: 'button', class: 'btn-mini', disabled: i === order.length - 1, 'aria-label': 'Mai jos · ' + SECTIONS[key], onclick: () => move(i, i + 1) }, '↓'))));
  }
  const commandFields = key => Object.entries(MOVEMENTS).filter(([id]) => key !== 'headEyeBindings' || id !== 'blink')
    .map(([id, name]) => field(key + '.' + id, name, 'select', ACTIONS));
  const headCommands = section('Comenzi pentru cap și privire',
    ...commandFields('headEyeBindings'), check('headEyeAutoScan', 'Treci automat la următoarea opțiune'));
  const customCommands = section('Comenzi pentru gesturi personalizate', ...commandFields('bindings'));
  const mappings = section('Durata și sensibilitatea mișcărilor',
    ...Object.entries(MOVEMENTS).map(([id, name]) => numeric('holdMs.' + id, name + ' · durată (ms)', 100, 10000, 10)),
    numeric('triggerPct', 'Prag de activare (% din mișcarea calibrată)', 10, 150),
    numeric('releasePct', 'Prag de revenire la repaus (%)', 1, 100));
  const voiceOptions = { '': 'Automat (voce locală)' };
  const voice = field('voiceURI', 'Voce pentru mesaj', 'select', voiceOptions);
  const voiceSelect = controls.get('voiceURI');
  function fillVoices() {
    const selected = voiceSelect.value || app.settings.voiceURI;
    const voices = app.speech.romanianVoices.filter(v => v.localService);
    voiceSelect.replaceChildren(h('option', { value: '' }, 'Automat (voce locală)'),
      ...voices.map(v => h('option', { value: v.voiceURI }, v.name)));
    if (selected && !voices.some(v => v.voiceURI === selected)) voiceSelect.append(h('option', { value: selected }, 'Vocea salvată (indisponibilă)'));
    voiceSelect.value = selected;
  }
  form.append(
    h('h1', {}, 'Reglaje și expresii'),
    section('Scriere rapidă',
      numeric('quickMs', 'Durata unui gest scurt (ms)', 200, 1500, 50),
      h('p', { class: 'muted' }, 'Gestul lung durează cu 700 ms mai mult. Un sunet scurt indică momentul când poți reveni la mijloc.'),
      h('p', {}, 'Adaugă expresiile preferate la „Cuvinte și expresii personale”. Fiecare expresie se poate scrie din inițiale.')),
    section('Cuvinte și expresii personale', check('showPhrases', 'Afișează lista de expresii pe tastatură'),
      label('Câte un cuvânt sau o expresie pe rând, în ordinea dorită', phrases),
      h('p', { class: 'muted' }, 'La scrierea rapidă, expresiile de aici au prioritate. Dacă au aceleași gesturi, prima din listă apare prima.'),
      preview,
      numeric('phrasePageSize', 'Număr maxim de opțiuni pe ecran în cele două coloane', 2, 8)),
    check('headSpeakGuidance', 'Rostește instrucțiunile de calibrare pentru cap și privire'),
    mappings,
    section('Capul stânga/dreapta · DA/NU și expresii',
      numeric('headLeftMs', 'Cap spre stânga · durată (ms)', 100, 10000, 10),
      numeric('headRightMs', 'Cap spre dreapta · durată (ms)', 100, 10000, 10),
      numeric('replyExtraMs', 'Întrebări · durată suplimentară pentru alte variante sau scriere (ms)', 300, 10000, 10),
      numeric('headTriggerPct', 'Prag de activare (% din mișcarea calibrată)', 10, 150),
      numeric('headReleasePct', 'Prag de revenire la mijloc (%)', 1, 100)),
    section('Controlul celorlalte tastaturi',
      field('writeGesture', 'Mișcare', 'select', { headEyes: 'Cap și privire', gaze: 'Privire în sus', blink: 'Clipit intenționat', custom: 'Gesturi personalizate' }),
      headCommands, customCommands,
      numeric('scanMs', 'Timp pentru fiecare opțiune (ms)', 200, 30000, 10),
      check('autoScan', 'Treci automat la următoarea opțiune în modul cu gesturi personalizate')),
    section('Litere și ordinea opțiunilor',
      field('letterMode', 'Cum alegi o literă', 'select', { direct: 'Direct, literă cu literă', groups: 'Întâi grupul, apoi litera' }),
      check('prioritizeLetters', 'În modul direct, oferă mai întâi literele care continuă cuvinte din dicționar și expresii'),
      label('Litere și simboluri în ordinea dorită', groups),
      h('p', { class: 'muted' }, 'În modul pe grupuri, fiecare rând formează un grup. Poți include cifre și punctuație.'),
      h('h3', {}, 'Ordinea pe tastatură'), orderBox,
      numeric('predictions', 'Număr maxim de sugestii (0 le oprește)', 0, 10),
      label('Dicționar de sugestii · cuvinte separate prin spații', dictionary),
      check('autoSpace', 'Adaugă spațiu după un cuvânt sau o expresie aleasă'),
      check('allowSpace', 'Spațiu'), check('allowDelete', 'Șterge o literă'), check('allowClear', 'Mesaj nou'), check('allowSpeak', 'Rostește mesajul'),
      check('pauseByBlink', 'Clipit lung pentru pauză în modul de clipit')),
    section('Spun ce gândesc',
      label('Începuturi de frază · câte unul pe rând', starters),
      h('p', { class: 'muted' }, 'Lasă lista goală pentru a ascunde începuturile de frază.'),
      field('personalSymbols', 'Semne de punctuație și simboluri', 'text')),
    section('Afișare, sunet și voce',
      numeric('fontPercent', 'Mărimea literelor și a mesajului (%)', 60, 200),
      field('focusColor', 'Culoarea opțiunii', 'color'), field('focusInk', 'Culoarea textului opțiunii', 'color'),
      check('showNext', 'Arată opțiunea care urmează'), check('playTick', 'Semnal sonor la alegere'),
      check('readOptions', 'Citește opțiunile cu voce românească'), voice,
      numeric('speechRate', 'Viteza vocii (1 = normal)', 0.3, 3, 0.05),
      numeric('volume', 'Volum sunete și voce (0–1)', 0, 1, 0.01)),
    h('p', { class: 'small muted' }, 'Cu camera pornită, meniul însoțitorului oferă calibrarea și ecranul de test cu reglajele pentru cameră și detecție.'),
    status);
  function fill(settings) {
    for (const [path, node] of controls) {
      const value = path.split('.').reduce((obj, key) => obj[key], settings);
      if (node.type === 'checkbox') node.checked = value;
      else node.value = String(value);
    }
    groups.value = settings.groups.join('\n');
    dictionary.value = settings.dictionary.join(' ');
    order = [...settings.sectionOrder];
    drawOrder();
  }
  function finish() {
    let name = app.writingReturn || 'start';
    if (app.started && name === 'write') name = app.writingDestination();
    if (app.started && ['calibration', 'movements', 'writingCalibration'].includes(name)) name = 'calibration';
    app.show(name);
  }
  function reveal(node) {
    for (let box = node.closest('details'); box; box = box.parentElement.closest('details')) box.open = true;
  }
  form.addEventListener('invalid', e => reveal(e.target), true);
  form.addEventListener('submit', e => {
    e.preventDefault();
    const settings = { ...app.settings, bindings: { ...app.settings.bindings }, headEyeBindings: { ...app.settings.headEyeBindings }, holdMs: { ...app.settings.holdMs } };
    for (const [path, node] of controls) {
      const [key, id] = path.split('.');
      let value = node.value;
      if (node.type === 'number') value = node.valueAsNumber;
      if (node.type === 'checkbox') value = node.checked;
      if (id) settings[key][id] = value;
      else settings[key] = value;
    }
    settings.sectionOrder = [...order];
    settings.dictionary = phraseList(dictionary.value.split(/\s+/u));
    settings.groups = groups.value.normalize('NFC').toLocaleUpperCase('ro').split(/\r?\n/).map(s => s.replace(/\s/gu, '')).filter(Boolean);
    function invalid(node, message) {
      status.textContent = message;
      reveal(node);
      node.focus();
    }
    if (!settings.groups.length) return invalid(groups, 'Adaugă cel puțin o literă sau un simbol.');
    if (settings.headReleasePct >= settings.headTriggerPct) return invalid(controls.get('headReleasePct'), 'Pragul de revenire a capului trebuie să fie sub cel de activare.');
    if (settings.releasePct >= settings.triggerPct) return invalid(controls.get('releasePct'), 'Pragul de revenire trebuie să fie sub cel de activare.');
    for (const [key, scan] of [['headEyeBindings', settings.headEyeAutoScan], ['bindings', settings.autoScan]]) {
      if (key === 'bindings' && settings.writeGesture !== 'custom') continue;
      const actions = Object.values(settings[key]);
      if (!actions.includes('choose')) return invalid(controls.get(key + '.up'), 'Atribuie comanda „Alege” cel puțin unei mișcări.');
      if (!scan && !actions.some(action => ['next', 'previous'].includes(action))) {
        return invalid(controls.get(key + '.right'), 'Alege un gest pentru schimbarea opțiunii sau pornește trecerea automată.');
      }
    }
    settings.phrases = phraseList(phrases.value.split(/\r?\n/));
    settings.sentenceStarters = phraseList(starters.value.split(/\r?\n/));
    if (!save('settings', settings)) {
      status.textContent = 'Telefonul nu a putut salva modificările. Formularul este încă deschis.';
      return;
    }
    app.settings = settings;
    app.sound.setVolume(settings.volume);
    app.speech.volume = settings.volume;
    app.speech.rate = settings.speechRate;
    app.speech.setVoice(settings.voiceURI);
    app.applyConfig();
    finish();
    if (!app.simpleWriting || app.mode !== 'write') showToast('Reglajele și expresiile au fost salvate.');
  });
  form.append(h('div', { class: 'row' },
    h('button', { class: 'btn btn-primary', type: 'submit' }, 'Salvează'),
    h('button', { class: 'btn btn-ghost', type: 'button', onclick: finish }, 'Renunță'),
    h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => {
      fill(DEFAULT_SETTINGS);
      status.textContent = 'Valorile inițiale sunt în formular. Apasă Salvează pentru a le aplica. Expresiile tale sunt păstrate.';
    } }, 'Valori inițiale de scriere')));
  fillVoices();
  fill(app.settings);
  app.speech.ready.then(() => { if (form.isConnected) fillVoices(); });
  return { el: form, onEscape: finish, mount() {
    if (app.editPhrases) {
      phrases.closest('details').open = true;
      phrases.focus();
      requestAnimationFrame(() => { if (form.isConnected) phrases.scrollIntoView({ block: 'center' }); });
    }
  } };
}
