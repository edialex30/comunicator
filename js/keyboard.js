// Ordinea urmează pozițiile de pe ecran. Configurația nu depinde de mesaj.
export const DIRECTIONS = ['up', 'left', 'right', 'down'];
const lower = text => text.toLocaleLowerCase('ro');
const startsSentence = text => !text || /[.!?…]\s*$/u.test(text);
const key = (label, action, hint = '') => ({ label, action, hint });
const back = key('Înapoi', 'home');
const literal = char => key(char, 'letter');

// Pe primul ecran literele se citesc alfabetic, pe rânduri.
// La pasul doi o literă singură se scrie direct, iar un grup se desface.
export const GROUPS = [
  { rows: ['AĂÂBCDEF'], choices: ['A', 'ĂÂB', 'CDF', 'E'] },
  { rows: ['GHIÎ', 'JKL', 'MNO'], choices: ['I', 'GHÎ', 'JKL', 'MNO'] },
  { rows: ['PQR', 'SȘT', 'ȚU'], choices: ['R', 'PQS', 'ȘȚU', 'T'] },
];

const alphabet = GROUPS.map(({ rows, choices }) => ({
  ...key(rows.join(''), 'group'),
  rows,
  direct: choices.filter(s => s.length === 1),
  choices: choices.map(s => s.length === 1 ? literal(s) : key(s, 'trio')),
}));
const edit = key('VWXYZ', 'edit', 'Spațiu · Șterge · Semne');

export class Keyboard {
  constructor(text = '') {
    this.text = text;
    this.history = [];
    this.home();
  }

  show(title, ...items) {
    this.title = title;
    this.items = items;
  }

  home() {
    this.atHome = true;
    this.show('Alege un grup', ...alphabet, edit);
  }

  select(direction) {
    const item = this.items[DIRECTIONS.indexOf(direction)];
    if (!item) return;
    return this.apply(item);
  }

  // Ambele tastaturi modifică aceeași ciornă și același istoric.
  apply(item) {
    const { action, label } = item;
    this.atHome = false;
    switch (action) {
      case 'group':
        this.show('Literă sau grup', ...item.choices);
        break;
      case 'trio':
      case 'symbols': {
        // Prima literă rămâne la stânga, cea din mijloc sus, ultima la dreapta.
        const [left, up, right] = [...label];
        this.show(action === 'trio' ? 'Alege litera' : 'Alege semnul',
          literal(up), literal(left), literal(right), back);
        break;
      }
      case 'edit':
        this.show('Litere și editare', key('Spațiu', 'space'),
          key(this.text || !this.history.length ? 'Șterge' : 'Recuperează', 'delete'),
          key('VWX', 'trio'), key('YZ', 'more', 'Semne · Înapoi'));
        break;
      case 'more':
        this.show('Litere și semne', literal('Z'), literal('Y'), key('Semne', 'marks', 'și editare'), back);
        break;
      case 'marks':
        this.show('Semne și editare', key('.,?', 'symbols'), key('!-…', 'symbols'),
          key('Editare', 'tools', 'Mesaj nou · Pauză'), back);
        break;
      case 'tools':
        this.show('Editare', null, key('Mesaj nou', 'new'), key('Pauză', 'pause'), back);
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
      case 'space':
        this.change(this.text && !/[\s-]$/u.test(this.text) ? this.text + ' ' : this.text);
        break;
      case 'delete':
        this.text = this.history.pop() ?? this.text.slice(0, -1);
        this.home();
        break;
      case 'letter':
        if (/[.,?!…-]/u.test(label)) {
          this.change(this.text.trimEnd() + label + (label === '-' ? '' : ' '));
        } else {
          this.change(this.text + (startsSentence(this.text) ? label : lower(label)));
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
