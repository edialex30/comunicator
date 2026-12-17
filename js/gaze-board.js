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
    this.grid = grid(page, this.portrait.matches, anchor);
    const { cols, rows, keys } = this.grid;
    this.pad.style.setProperty('--cols', cols);
    this.pad.style.setProperty('--rows', rows);
    this.pad.replaceChildren(...keys.map(button));
    this.onLayout();
  }

  // Zonele sunt recitite doar la schimbarea tastelor, nu la fiecare cadru.
  layout() {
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
