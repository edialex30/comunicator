import { COMMON, phraseList } from './spelling.js';
import { MovementInput } from './movements.js';

export const DIRECTIONS = ['up', 'left', 'right', 'down'];
export const ARROWS = ['↑', '←', '→', '↓'];
export const LETTERS = ['AĂÂBCD', 'EFGHIÎJKL', 'MNOPQR', 'SȘTȚUVWXYZ'];
const letterCode = new Map(LETTERS.flatMap((group, i) => [...group].map(c => [c, String(i)])));
const normalize = text => text.normalize('NFC').toLocaleUpperCase('ro').replaceAll('Ş', 'Ș').replaceAll('Ţ', 'Ț');

export function encode(text) {
  return [...normalize(text)].map(c => letterCode.get(c) ?? '').join('');
}

export function shortcut(phrase) {
  const parts = phrase.trim().split(/\s+/u).map(encode).filter(Boolean);
  return parts.length > 1 ? parts.map(code => code[0]).join('') : '';
}

const expressions = [
  'Vreau apă', 'Te iubesc', 'Mi-e dor de tine', 'Mai stai puțin cu mine', 'Vreau să vorbim',
  'Mă simt bine', 'Am nevoie de ajutor', 'Îți mulțumesc', 'Vreau să mă odihnesc', 'Vreau să ascult muzică',
];

// Codurile rămân fixe. La fiecare pas verificăm doar cuvintele cu același început.
export class WordIndex {
  constructor(settings, phrases, words) {
    const saved = settings.showPhrases ? phrases : [];
    this.favourites = settings.showPhrases ? phraseList([...saved, ...expressions]) : [];
    this.shortcuts = new Map();
    this.byPrefix = new Map();
    const personal = phraseList([...this.favourites, ...settings.sentenceStarters]);
    for (const phrase of personal) {
      const key = shortcut(phrase);
      if (!key) continue;
      if (!this.shortcuts.has(key)) this.shortcuts.set(key, []);
      this.shortcuts.get(key).push(phrase);
    }
    const list = phraseList([...saved, ...settings.dictionary, ...COMMON, 'a', 'o', 'e', 'și', 'să',
      'te', 'iubesc', 'mama', 'tata', 'dor', 'vreau', 'ajutor', 'perna', 'familia', 'mâine',
      ...personal.flatMap(p => p.toLocaleLowerCase('ro').match(/\p{L}+/gu) || []), ...words]);
    for (const word of list) {
      if (!/^[a-zăâîșț]+$/iu.test(word)) continue;
      const code = encode(word);
      const entry = { code, word };
      for (let n = 1; n <= Math.min(code.length, 3); n++) {
        const prefix = code.slice(0, n);
        if (!this.byPrefix.has(prefix)) this.byPrefix.set(prefix, []);
        this.byPrefix.get(prefix).push(entry);
      }
    }
  }

  matches(code) {
    if (!code) return this.favourites;
    const rows = this.byPrefix.get(code.slice(0, 3)) || [];
    const exact = [], longer = [];
    for (const entry of rows) {
      if (entry.code === code) exact.push(entry.word);
      else if (longer.length < 6 && entry.code.startsWith(code)) longer.push(entry.word);
    }
    const phrases = this.shortcuts.get(code) || [];
    return [...phrases, ...exact, ...longer];
  }
}

// Menținerea prelungește același gest. Alegerea scurtă se emite doar la
// revenirea la mijloc, niciodată înaintea unei comenzi lungi.
export class DirectionInput {
  constructor(settings, samples) {
    const ms = settings.quickMs ?? 400;
    this.input = new MovementInput({
      ...settings, bindings: { up: 'up', left: 'left', right: 'right', down: 'down', blink: 'off' },
      holdMs: { up: ms, left: ms, right: ms, down: ms },
    }, samples);
    this.reset();
  }

  reset() {
    this.input.reset();
    this.pending = null;
    this.extra = 0;
  }

  update(frame) {
    const input = this.input;
    if (frame.t - input.last > 400) this.reset();
    const id = input.update(frame);
    if (!Number.isFinite(input.last)) { this.reset(); return; }
    if (id) {
      this.pending = id;
      this.since = frame.t;
      this.extra = 0;
    }
    const direction = this.pending;
    if (!direction) return;
    if (input.ready) {
      this.pending = null;
      return { direction, long: false };
    }
    const active = input.ids.filter(key => {
      const sample = input.samples[key];
      return (frame.values[sample.key] - sample.base) / sample.span >= input.settings.triggerPct / 100;
    });
    if (active.some(key => key !== direction)) { this.reset(); return; }
    if (!active.length) this.since = frame.t;
    this.extra = Math.min(1, (frame.t - this.since) / 700);
    if (this.extra < 1) return;
    this.reset();
    return { direction, long: true };
  }
}

const option = (label, action, value) => ({ label, action, value });
const back = option('Înapoi', 'back');

export class QuickBoard {
  constructor(text, index, symbols) {
    this.text = text;
    this.index = index;
    this.symbols = [...new Set([...(symbols + '.,?!-')].filter(s => s.trim()))];
    this.code = '';
    this.literal = false;
    this.previous = null;
    this.home();
  }

  home() {
    this.matches = this.index.matches(this.code);
    this.screen = 'keyboard';
    this.items = LETTERS.map((letters, i) => option(letters, this.literal ? 'group' : 'add', i));
    let up;
    if (this.literal) up = option('Spațiu', 'space');
    else if (!this.code) up = this.matches.length ? option('Expresii', 'variants', 0) : null;
    else up = this.matches.length ? option('Alege', 'word', this.matches[0]) : option('Litere', 'literal');
    this.holds = [
      up,
      option(!this.text && !this.code && this.previous ? 'Recuperează' : 'Șterge', 'delete'),
      this.code && this.matches.length > 1 ? option('Variante', 'variants') : option('Semne', 'symbols'),
      option('Comenzi', 'menu'),
    ];
  }

  page(screen, items) {
    this.screen = screen;
    this.items = items;
    this.holds = [...items];
    if (screen === 'group') this.holds[3] = back;
  }

  alternatives(offset = 1) {
    const options = this.matches.slice(offset, offset + 2).map(word => option(word, 'word', word));
    this.page('variants', [options[0], options[1],
      offset + 2 < this.matches.length ? option('Mai multe', 'variants', offset + 2) : null, back]);
  }

  // Cel mult trei gesturi pentru orice literă, inclusiv pentru nume necunoscute.
  group(letters) {
    if (letters.length <= 3) {
      const keys = [...letters].map(c => option(c, 'letter', c.toLocaleLowerCase('ro')));
      this.page('letter', [keys[0], keys[1], keys[2], back]);
    } else {
      const groups = letters.match(/.{1,3}/gu).map(g => option(g, 'subgroup', g));
      this.page('group', [groups[0], groups[1], groups[2], groups[3] || back]);
    }
  }

  act(direction, long = false) {
    const entry = (long ? this.holds : this.items)[DIRECTIONS.indexOf(direction)];
    if (!entry) return;
    const { action, value } = entry;
    const before = this.text;
    switch (action) {
      case 'add': this.code += value; break;
      case 'variants':
        if (this.matches.length) return this.alternatives(value);
        return;
      case 'delete':
        if (this.code) this.code = this.code.slice(0, -1);
        else if (this.previous !== null) { this.text = this.previous; this.previous = null; }
        else this.text = [...this.text].slice(0, -1).join('');
        break;
      case 'word':
        this.text = (this.text && !/[\s-]$/u.test(this.text) ? this.text + ' ' : this.text) + value + ' ';
        this.code = '';
        break;
      case 'menu':
        return this.page('menu', [this.text.trim() ? option('Rostește', 'speak') : null, option(this.literal ? 'Cuvinte' : 'Litere', 'literal'),
          option('Alte comenzi', 'tools'), back]);
      case 'tools':
        return this.page('tools', [option('Semne', 'symbols'), option('Mesaj nou', 'new'), option('Odihnă', 'rest'), back]);
      case 'rest':
        this.page('rest', []);
        this.holds[0] = option('Reiau scrierea', 'back');
        return;
      case 'symbols': return this.group(this.symbols.slice(0, 12).join(''));
      case 'literal':
        this.code = '';
        this.literal = !this.literal;
        break;
      case 'group': return this.group(LETTERS[value]);
      case 'subgroup': return this.group(value);
      case 'letter':
        if (/^[.,?!:;…\-]$/u.test(value)) this.text = this.text.trimEnd();
        this.text += value;
        break;
      case 'space': if (this.text && !/\s$/u.test(this.text)) this.text += ' '; break;
      case 'new': return this.page('confirm', [option('Păstrează', 'back'), null, option('Șterge tot', 'clear'), back]);
      case 'clear': this.code = ''; this.text = ''; break;
      case 'speak': if (!this.text.trim()) return; break;
      case 'back': break;
    }
    if (this.text !== before && action !== 'delete') this.previous = before;
    this.home();
    return action;
  }
}
