// Aceeași ordine personalizată se folosește la scriere directă și la scriere pe grupuri.
export const GROUPS = ['AEIOU', 'NRSTL', 'CMDPB', 'FGHVZ', 'ĂÂÎȘȚ', 'JQKWXY'];
export const DEFAULT_PHRASES = ['Da', 'Nu', 'Mai așteaptă puțin', 'Vreau să spun ceva'];
export const SECTIONS = { predictions: 'Sugestii', letters: 'Litere', phrases: 'Expresii', space: 'Spațiu', edit: 'Mesaj' };
export const COMMON = ('da nu mai bine vreau este sunt aici acolo acum puțin mult încă gata te rog mulțumesc ' +
  'apă aer pernă pătură poziție lumină frig cald doare obosit stânga dreapta sus jos ' +
  'vorbim familie telefon muzică timp așteaptă schimbă ajută iubesc').split(' ');

const fold = text => text.toLocaleLowerCase('ro').normalize('NFD').replace(/\p{M}/gu, '');
const wordAtEnd = /[\p{L}\p{M}]+$/u;

export function phraseList(lines) {
  const seen = new Set();
  return lines.map(line => line.trim().normalize('NFC')).filter(line => {
    const key = line.toLocaleLowerCase('ro');
    if (!line || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function completions(text, phrases, dictionary = COMMON) {
  const prefix = text.match(wordAtEnd)?.[0];
  if (!prefix) return [];
  const key = fold(prefix);
  const words = phrases.flatMap(p => p.match(/[\p{L}\p{M}]+/gu) || []);
  return phraseList([...phrases, ...words, ...dictionary])
    .filter(p => fold(p).startsWith(key) && p.toLocaleLowerCase('ro') !== prefix.toLocaleLowerCase('ro'));
}

const spaced = text => text && !/\s$/u.test(text) ? text + ' ' : text;
const item = (action, label, value = label) => ({ action, label, value });

function directLetters(text, phrases, settings) {
  const letters = [...new Set(settings.groups.join(''))];
  const prefix = text.match(wordAtEnd)?.[0];
  if (!prefix || !settings.prioritizeLetters) return letters;
  const key = fold(prefix);
  const length = [...key].length;
  const words = new Set([...settings.dictionary, ...phrases.flatMap(p => p.match(/[\p{L}\p{M}]+/gu) || [])]
    .map(w => w.toLocaleUpperCase('ro').normalize('NFC')));
  const counts = new Map();
  for (const word of words) {
    if (!fold(word).startsWith(key)) continue;
    const next = [...word][length];
    if (next) counts.set(next, (counts.get(next) || 0) + 1);
  }
  return letters.sort((a, b) => (counts.get(b) || 0) - (counts.get(a) || 0));
}

export class SpellingBoard {
  constructor(text, phrases, settings, suggestIdeas = null) {
    this.text = text;
    this.phrases = phrases;
    this.settings = settings;
    this.suggestIdeas = suggestIdeas;
    this.home();
  }

  home() {
    const s = this.settings;
    const prefix = this.text.match(wordAtEnd)?.[0];
    const ideas = s.predictions && prefix && this.suggestIdeas ? this.suggestIdeas(prefix) : [];
    const words = s.predictions ? phraseList([...ideas, ...completions(this.text, this.phrases, s.dictionary)]).slice(0, s.predictions) : [];
    const grouped = s.letterMode === 'groups';
    this.page = grouped ? 'Grupuri de litere' : 'Alege litera';
    const sections = {
      predictions: words.map(w => item('complete', w)),
      letters: grouped ? s.groups.map(g => item('group', [...g].join(' '), g))
        : directLetters(this.text, this.phrases, s).map(c => item('letter', c)),
      phrases: s.showPhrases && this.phrases.length ? [item('phrases', 'Expresii', 0)] : [],
      space: s.allowSpace && this.text && spaced(this.text) !== this.text ? [item('space', 'Spațiu')] : [],
      edit: this.text && (s.allowSpeak || s.allowDelete || s.allowClear) ? [item('edit', 'Mesaj')] : [],
    };
    this.items = s.sectionOrder.flatMap(key => sections[key]);
    if (s.returnToReplies) this.items.push(item('replies', 'Înapoi la replici'));
    this.index = 0;
  }

  next(step = 1) { this.index = (this.index + step + this.items.length) % this.items.length; }
  get current() { return this.items[this.index]; }

  submenu(title, choices) {
    this.page = title;
    this.items = [...choices, item('home', 'Înapoi')];
    this.index = 0;
  }

  choose() {
    const { action, value } = this.current;
    return this.run(action, value);
  }

  run(action, value) {
    const s = this.settings;
    switch (action) {
      case 'group':
        this.submenu('Alege litera', [...value].map(c => item('letter', c)));
        return;
      case 'phrases': {
        if (!s.showPhrases || !this.phrases.length) return;
        value ??= 0;
        const choices = this.phrases.slice(value, value + 5).map(p => item('append', p));
        if (value + 5 < this.phrases.length) choices.push(item('phrases', 'Mai multe', value + 5));
        this.submenu('Expresii', choices);
        return;
      }
      case 'edit':
        this.submenu('Mesaj', [
          s.allowSpeak && item('speak', 'Rostește'),
          s.allowSpace && item('space', 'Spațiu'),
          s.allowDelete && item('delete', 'Șterge o literă'),
          s.allowClear && item('new', 'Mesaj nou'),
          s.returnToReplies && item('replies', 'Înapoi la replici'),
        ].filter(Boolean));
        return;
      case 'new':
        this.submenu('Începi alt mesaj?', [item('home', 'Păstrează mesajul'), item('clear', 'Șterge mesajul')]);
        return;
      case 'letter': this.text += value.toLocaleLowerCase('ro'); break;
      case 'complete': this.text = this.text.replace(wordAtEnd, () => value) + (s.autoSpace ? ' ' : ''); break;
      case 'append': this.text = spaced(this.text) + value + (s.autoSpace ? ' ' : ''); break;
      case 'space': if (s.allowSpace) this.text = spaced(this.text); break;
      case 'delete': if (s.allowDelete) this.text = [...this.text].slice(0, -1).join(''); break;
      case 'speak': if (!s.allowSpeak || !this.text.trim()) return; break;
      case 'clear': this.text = ''; break;
    }
    this.home();
    return action;
  }
}

export class PersonalMessageBoard extends SpellingBoard {
  constructor(text, phrases, settings) {
    super(text, phrases, settings);
    this.previousText = null;
    this.waitForMessage();
  }

  waitForMessage() {
    this.waiting = true;
    this.page = 'Când vrei să vorbești';
    this.items = [item('begin', this.text ? 'Continui mesajul' : 'Vreau să spun ceva')];
    this.index = 0;
  }

  home() {
    super.home();
    this.waiting = false;
    if (!this.items.some(option => option.action === 'edit')) this.items.push(item('edit', 'Mesaj'));
    if (this.settings.sentenceStarters.length) this.items.push(item('starters', 'Începuturi de frază'));
  }

  run(action, value) {
    if (this.waiting) {
      if (action !== 'begin') return;
      this.home();
      return 'begin';
    }
    if (action === 'wait') {
      this.waitForMessage();
      return 'wait';
    }
    if (action === 'starters') {
      this.submenu('Începuturi de frază', this.settings.sentenceStarters.map(phrase => item('append', phrase)));
      return;
    }
    if (action === 'symbols') {
      const symbols = [...new Set([...this.settings.personalSymbols].filter(char => char.trim()))];
      this.submenu('Semne', symbols.map(char => item('symbol', char)));
      return;
    }
    if (action === 'symbol') {
      this.previousText = this.text;
      if (/^[.,?!:;…\-]$/u.test(value)) this.text = this.text.trimEnd();
      this.text += value;
      this.home();
      return 'symbol';
    }
    if (action === 'undo' && this.previousText !== null) {
      this.text = this.previousText;
      this.previousText = null;
      this.home();
      return 'undo';
    }
    const before = this.text;
    const result = super.run(action, value);
    if (this.text !== before) this.previousText = before;
    if (action === 'edit') {
      if (this.settings.allowDelete && this.previousText !== null) {
        const index = this.current.action === 'speak' ? 1 : 0;
        this.items.splice(index, 0, item('undo', 'Anulează ultima modificare'));
      }
      const options = this.settings.personalSymbols.trim() ? [item('symbols', 'Semne')] : [];
      this.items.splice(this.items.length - 1, 0, ...options, item('wait', 'Revin mai târziu'));
    }
    return result;
  }
}
