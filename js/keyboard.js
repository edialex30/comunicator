// Ordinea urmează pozițiile de pe ecran. Fiecare nod are cel mult patru opțiuni.
export const DIRECTIONS = ['up', 'left', 'right', 'down'];
export const GROUPS = ['AĂÂBCDEFG', 'HIÎJKLMNO', 'PQRSȘTȚUV'];
const lower = text => text.toLocaleLowerCase('ro');
const upper = text => text.toLocaleUpperCase('ro');
const lastWord = /[a-zăâîșț]+$/iu;
const startsSentence = text => !text || /[.!?]\s*$/u.test(text);

// Continuările sunt propuse numai în grupul care conține următoarea literă.
// O completare nu schimbă niciodată literele pe care autorul le-a scris deja.
const next = new Map([
  ['', ['vreau', 'am', 'mi-e', 'te', 'cum', 'hai']],
  ['vreau', ['apă', 'să ascult', 'muzică']],
  ['vreau să', ['ascult', 'vorbesc', 'ies']],
  ['aș vrea', ['să', 'apă', 'mai']],
  ['să ascult', ['muzică', 'radioul', 'ceva']],
  ['să ascultăm', ['muzică', 'radioul', 'ceva']],
  ['să vorbesc', ['cu tine', 'mai târziu', 'puțin']],
  ['vreau să vorbesc cu', ['tine', 'mama', 'cineva']],
  ['să ies', ['afară', 'puțin', 'mai târziu']],
  ['hai', ['să vorbim', 'împreună', 'afară']],
  ['am', ['nevoie', 'o', 'ceva', 'puțin']],
  ['am nevoie', ['de', 'să', 'imediat']],
  ['am nevoie de', ['ajutor', 'liniște', 'tine']],
  ['te', ['iubesc', 'rog', 'ascult']],
  ['te rog', ['ajută-mă', 'mai', 'să']],
  ['mi-e', ['dor', 'sete', 'foame', 'mai']],
  ['îmi este', ['dor', 'sete', 'mai']],
  ['dor', ['de tine', 'să', 'mult']],
  ['cum', ['ești', 'te simți', 'mai ești']],
  ['mă', ['simt', 'doare', 'întreb']],
  ['mă simt', ['bine', 'mai bine', 'puțin']],
  ['mai', ['stai', 'bine', 'mult']],
  ['mai stai', ['puțin', 'cu mine', 'lângă mine']],
  ['puțin', ['cu mine', 'mai', 'te rog']],
  ['apă', ['te rog', 'rece', 'cu', 'mai']],
  ['muzică', ['mai încet', 'te rog', 'acum']],
  ['nu', ['vreau', 'am', 'mai']],
  ['îți', ['mulțumesc', 'spun', 'doresc']],
  ['la', ['mulți ani', 'revedere', 'fel']],
]);
const common = ('apă bine da nu te mai vreau sunt am aici aș acum dacă ești eu familie foarte gata ' +
  'hai îmi în iubesc joc la mama mulțumesc ne o pentru când și să tata tine tot tu un vreau zi ' +
  'ajută ajutor ascult bucuroasă bună cafea cald ceva ce cum de doare dor este frig gândesc iar ' +
  'muzică mâine nevoie obosit puțin rog somn stai telefon timp vorbim vorbesc').split(' ');

export class Predictor {
  constructor(words = []) {
    this.byStart = new Map();
    for (const word of new Set([...common, ...words])) {
      if (!/^[a-zăâîșț]+$/u.test(word)) continue;
      const key = word[0];
      if (!this.byStart.has(key)) this.byStart.set(key, []);
      this.byStart.get(key).push(word);
    }
  }

  suggestions(text) {
    const prefix = text.match(lastWord)?.[0] || '';
    const before = text.slice(0, text.length - prefix.length);
    const context = lower(before.trimEnd());
    const partial = lower(prefix);
    const result = GROUPS.map(() => '');
    function offer(word) {
      if (!word.startsWith(partial) || word.length <= partial.length || word.length > 20) return;
      const group = GROUPS.findIndex(g => g.includes(upper(word[partial.length])));
      if (group < 0 || result[group]) return;
      const rest = word.slice(prefix.length);
      result[group] = prefix + (!prefix && startsSentence(before) ? upper(rest[0]) + rest.slice(1) : rest);
    }
    const parts = context.split(/\s+/u).slice(-4);
    if (startsSentence(before)) next.get('').forEach(offer);
    else for (let i = 0; i < parts.length; i++) next.get(parts.slice(i).join(' '))?.forEach(offer);
    // Cuvintele din mesaj reapar primele. Nu păstrăm un istoric al conversațiilor.
    if (partial) (context.match(/[a-zăâîșț]+/gu) || []).reverse().forEach(offer);
    for (const word of partial ? this.byStart.get(partial[0]) || [] : common) {
      offer(word);
      if (result.every(Boolean)) break;
    }
    return result;
  }
}

const key = (label, action, value = label, hint = '') => ({ label, action, value, hint });
const back = key('Înapoi', 'home');
const literal = char => key(char, 'letter');
const symbols = chars => key([...chars].join('  '), 'symbols', chars);

export class Keyboard {
  constructor(text = '', predictor = new Predictor()) {
    this.predictor = predictor;
    this.text = text;
    this.history = [];
    this.home();
  }

  show(title, ...items) {
    this.title = title;
    this.items = items;
    return items;
  }

  home() {
    this.atHome = true;
    const words = this.predictor.suggestions(this.text);
    this.show('Alege un grup',
      ...GROUPS.map((letters, i) => key(letters, 'group', letters, words[i])),
      key('WXYZ', 'edit', null, 'Spațiu · Șterge · Semne'));
  }

  select(direction) {
    const item = this.items[DIRECTIONS.indexOf(direction)];
    if (!item) return;
    const { action, value, hint } = item;
    this.atHome = false;
    switch (action) {
      case 'group': {
        const sets = value.match(/.{3}/gu).map(s => key(s, 'trio'));
        this.show(hint ? 'Cuvânt sau litere' : 'Alege grupul mic', hint ? key(hint, 'word') : back, ...sets);
        break;
      }
      case 'trio':
      case 'symbols':
        this.show(action === 'trio' ? 'Alege litera' : 'Alege semnul', ...[...value].map(literal), back);
        break;
      case 'edit':
        this.show('Litere și editare', key('Spațiu', 'space'), key(this.text || !this.history.length ? 'Șterge' : 'Recuperează', 'delete'),
          key('WXY', 'trio'), key('Z', 'more', null, 'Semne · Înapoi'));
        break;
      case 'more':
        this.show('Litere și semne', literal('Z'), symbols('.,?'), key('Mai multe', 'tools'), back);
        break;
      case 'tools':
        this.show('Editare', symbols('!-…'), key('Mesaj nou', 'new'), key('Pauză', 'pause'), back);
        break;
      case 'new':
        this.show('Ștergi mesajul întreg?', key('Păstrează', 'home'), null, key('Șterge tot', 'clear'), back);
        break;
      case 'pause':
        this.show('Pauză', key('Continuă', 'home'), null, null, null);
        break;
      case 'clear':
        this.change('');
        break;
      case 'word': {
        const base = this.text.replace(lastWord, '');
        this.change(base + value + ' ');
        break;
      }
      case 'space':
        this.change(this.text && !/[\s-]$/u.test(this.text) ? this.text + ' ' : this.text);
        break;
      case 'delete':
        this.text = this.history.pop() ?? this.text.slice(0, -1);
        this.home();
        break;
      case 'letter':
        if (/[.,?!…-]/u.test(value)) {
          this.change(this.text.trimEnd() + value + (value === '-' ? '' : ' '));
        } else {
          this.change(this.text + (startsSentence(this.text) ? value : lower(value)));
        }
        break;
      case 'home':
        this.home();
        break;
    }
    return action;
  }

  change(text) {
    if (this.text !== text) {
      this.history.push(this.text);
      if (this.history.length > 50) this.history.shift();
      this.text = text;
    }
    this.home();
  }
}
