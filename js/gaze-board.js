import { DIRECTIONS } from './keyboard.js';

const alphabet = 'AĂÂBCDEFGHIÎJKLMNOPQRSȘTȚUVWXYZ';
const commands = {
  marks: 'Semne', space: 'Spațiu', delete: 'Șterge', pause: 'Pauză',
  new: 'Mesaj nou', back: 'Înapoi', keep: 'Păstrează', clear: 'Șterge tot', resume: 'Continuă',
};
const icons = {
  space: 'M3 9v6h18V9',
  delete: 'M3 12l6-8h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H9z M12 9l6 6m0-6-6 6',
  pause: 'M7 5h3v14H7zM14 5h3v14h-3z',
  resume: 'M6 4v16l13-8z',
  back: 'M9 5l-7 7 7 7 M2 12h20',
};

const key = (id, span = 1) => ({ id, span });
const letters = text => [...text].map(id => key(id));
const actions = ['marks', 'space', 'delete', 'pause'];

// Pe o singură axă despărțim cele patru opțiuni în două perechi. Dacă
// au rămas doar două opțiuni, fiecare ocupă direct jumătate de ecran.
export function zoneGrid(editor, axes, pair) {
  const cols = axes === 'y' ? 1 : 2;
  const rows = axes === 'x' ? 1 : 2;
  const options = pair || DIRECTIONS.filter((_, i) => editor.items[i]);
  const groups = axes === 'xy' ? DIRECTIONS.map((d, i) => editor.items[i] ? [d] : []) :
    options.length > 2 ? [options.slice(0, 2), options.slice(2)] : [options.slice(0, 1), options.slice(1)];
  const keys = groups.map((dirs, i) => {
    const items = dirs.map(d => editor.items[DIRECTIONS.indexOf(d)]);
    const slow = items.length === 1 && (items[0].action === 'clear' || items[0].label === 'Continuă');
    return {
      id: 'zone' + i, dirs, items, slow, x: (i % cols + .5) / cols, y: (Math.floor(i / cols) + .5) / rows,
      w: 1 / cols, h: 1 / rows,
    };
  });
  return { cols, rows, keys };
}

function zoneButton({ id, items }) {
  const el = document.createElement('button');
  el.type = 'button';
  el.dataset.key = id;
  el.className = 'zone';
  el.disabled = !items.length;
  el.classList.toggle('pair', items.length === 2);
  for (const item of items) {
    const label = document.createElement('span');
    label.className = item.action;
    if (['group', 'trio', 'edit', 'more', 'symbols'].includes(item.action)) {
      const rows = item.label.length === 8 ? [item.label.slice(0, 4), item.label.slice(4)] :
        item.rows || [item.label];
      label.textContent = rows.map(r => [...r].join(' ')).join('\n');
    } else label.textContent = item.label;
    if (item.hint) {
      const hint = document.createElement('small');
      hint.textContent = item.hint;
      label.append(hint);
    }
    el.append(label);
  }
  return el;
}

// Pozițiile logice sunt independente de spațiile dintre taste.
function arrange(cols, items) {
  let slot = 0;
  const keys = items.map(k => {
    const cell = { ...k, col: slot % cols, row: Math.floor(slot / cols) };
    slot += k.span;
    return cell;
  });
  return { cols, rows: slot / cols, keys };
}

export function grid(page, portrait, anchor) {
  if (page === 'marks') return arrange(3, [...letters('.,?!-…'), key('back', 2), key('new')]);
  if (page === 'confirm') return arrange(2, [key('keep'), key('clear')]);
  if (page === 'paused') return arrange(1, [key('resume')]);

  const cols = portrait ? 6 : 8;
  const full = arrange(cols, [...letters(alphabet + '.'), ...actions.map(id => key(id, portrait ? 1 : 2))]);
  if (page !== 'zoom') return full;

  // O fereastră 3 × 3, deplasată spre interior la margini. Tastele late
  // păstrează o singură zonă chiar dacă ocupă două celule în grilă.
  const selected = full.keys.find(k => k.id === anchor);
  const x = Math.max(0, Math.min(cols - 3, selected.col - 1));
  const y = Math.max(0, Math.min(full.rows - 3, selected.row - 1));
  const nearby = [];
  for (const k of full.keys) {
    if (k.row < y || k.row >= y + 3) continue;
    const span = Math.min(k.col + k.span, x + 3) - Math.max(k.col, x);
    if (span > 0) nearby.push(key(k.id, span));
  }
  return arrange(3, nearby);
}

function button({ id, span }) {
  const el = document.createElement('button');
  el.type = 'button';
  el.dataset.key = id;
  el.style.gridColumn = 'span ' + span;
  const label = commands[id];
  if (label) {
    el.className = 'command';
    el.setAttribute('aria-label', label);
    el.title = label;
    if (icons[id]) {
      el.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + icons[id] + '"/></svg>';
    } else if (id === 'marks') el.innerHTML = '<b aria-hidden="true">?!</b>';
    const name = document.createElement('span');
    name.textContent = label;
    el.append(name);
  } else el.textContent = id;
  return el;
}

export class GazeBoard {
  constructor(pad, back, editor, manual, onLayout) {
    this.pad = pad;
    this.back = back;
    this.editor = editor;
    this.onLayout = onLayout;
    this.portrait = window.matchMedia('(max-aspect-ratio: 1/1)');
    pad.onclick = event => {
      const key = event.target.closest('[data-key]');
      if (key) manual(key.dataset.key);
    };
    back.onclick = () => manual('back');
  }

  show(page = 'letters', anchor) {
    this.progress(null, 0);
    this.page = this.pad.dataset.page = page;
    this.back.hidden = page !== 'zoom';
    const zones = page === 'zones';
    this.pair = zones ? anchor : null;
    document.body.dataset.zones = zones ? this.axes : '';
    this.grid = zones ? zoneGrid(this.editor, this.axes, this.pair) : grid(page, this.portrait.matches, anchor);
    const { cols, rows, keys } = this.grid;
    this.pad.style.setProperty('--cols', cols);
    this.pad.style.setProperty('--rows', rows);
    this.pad.replaceChildren(...keys.map(zones ? zoneButton : button));
    this.onLayout();
  }

  setZones(axes) {
    if ((axes || null) === (this.axes || null)) return;
    this.axes = axes;
    this.editor.home();
    this.show(axes ? 'zones' : 'letters');
  }

  get atHome() {
    return this.page === 'zones' ? !this.pair && this.editor.atHome : this.page === 'letters';
  }

  // Zonele sunt recitite doar la schimbarea tastelor, nu la fiecare cadru.
  layout() {
    if (this.page === 'zones') {
      return { page: this.page, keys: this.grid.keys.filter(k => k.items.length) };
    }
    const width = window.innerWidth, height = window.innerHeight;
    const { cols, rows } = this.grid;
    const area = this.pad.getBoundingClientRect();
    const areaWidth = area.width / width, areaHeight = area.height / height;
    const style = getComputedStyle(this.pad);
    const gapX = parseFloat(style.columnGap), gapY = parseFloat(style.rowGap);
    const keys = [...this.pad.children].map((el, i) => {
      const { id } = this.grid.keys[i];
      const box = el.getBoundingClientRect();
      return {
        id, x: (box.x + box.width / 2) / width, y: (box.y + box.height / 2) / height,
        w: (box.width + gapX) / width, h: (box.height + gapY) / height,
      };
    });
    if (this.page === 'zoom') {
      const b = this.back.getBoundingClientRect();
      keys.push({ id: 'back', x: (b.x + b.width / 2) / width, y: (b.y + b.height / 2) / height,
        w: b.width / width, h: b.height / height });
    }
    // Încheiem pe mesaj, unde menținerea privirii nu scrie nimic.
    const checks = this.page === 'letters' ? [
      keys[1], keys[cols * (rows - 2) + 1], keys[cols * (rows - 1) - 2], keys[cols - 2],
      { x: .60, y: area.y / height / 2 },
    ] : [];
    return { width, height, areaWidth, areaHeight, cols, rows, keys, page: this.page, checks };
  }

  select(id, zoom = false) {
    if (this.page === 'zones') {
      if (id === 'back') {
        if (!this.pair) this.editor.home();
      } else if (id === 'delete') this.editor.apply({ action: 'delete' });
      else {
        const { dirs } = this.grid.keys.find(k => k.id === id);
        if (dirs.length > 1) return this.show('zones', dirs);
        this.editor.select(dirs[0]);
      }
      return this.show('zones');
    }
    if (zoom && this.page === 'letters') return this.show('zoom', id);
    if (id === 'marks') return this.show('marks');
    if (id === 'new') return this.show('confirm');
    if (id === 'pause') return this.show('paused');
    if (['back', 'resume', 'keep'].includes(id)) return this.show();
    const action = commands[id] ? id : 'letter';
    this.editor.apply({ action, label: id });
    if (this.page !== 'letters') this.show();
    const el = [...this.pad.children].find(k => k.dataset.key === id);
    if (el) {
      el.classList.add('written');
      setTimeout(() => el.classList.remove('written'), 250);
    }
  }

  progress(id, amount) {
    if (this.focus?.dataset.key !== id) {
      this.focus?.classList.remove('active');
      this.focus?.style.removeProperty('--hold');
      this.focus = id === 'back' && !this.back.hidden ? this.back :
        id ? [...this.pad.children].find(k => k.dataset.key === id) : null;
      this.focus?.classList.add('active');
    }
    this.focus?.style.setProperty('--hold', String(amount));
  }
}
