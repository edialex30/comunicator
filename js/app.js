import { Keyboard, Predictor, DIRECTIONS } from './keyboard.js';
import { Camera, validPoses } from './camera.js';
import { installNetGuard } from './netguard.js';
import { load, save, readDraft, saveDraft } from './store.js';
import { Sound } from './audio.js';

installNetGuard();

const get = id => document.getElementById(id);
const board = new Keyboard(readDraft(load('quickDraft', null) === null ? 'draft' : 'quickDraft').text);
const sound = new Sound();
const options = get('options');
const speed = get('speed');
const tone = get('tone');
const undo = get('undo');
const cameraButton = get('camera');
const status = get('status');
const keys = [...document.querySelectorAll('[data-dir]')];
const labels = ['Ochi sus', 'Cap stânga', 'Cap dreapta', 'Ochi jos'];
const arrows = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
const ms = load('directionMs', 400);
speed.value = String([250, 400, 650, 900].includes(ms) ? ms : 400);
tone.checked = load('directionTone', true) === true;
sound.setVolume(.45);

function span(className, value = '') {
  const part = document.createElement('span');
  part.className = className;
  part.textContent = value;
  return part;
}

keys.forEach((key, index) => {
  const motion = span('motion');
  motion.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 21V3M4 11l8-8 8 8"/></svg>';
  motion.append(labels[index]);
  key.append(motion, span('face'), span('hint'));
  key.addEventListener('click', () => manual(key.dataset.dir));
});

function updateKey(key, index) {
  const item = board.items[index];
  const [, face, hint] = key.children;
  key.disabled = !item;
  key.dataset.kind = item?.action || '';
  if (!item) {
    key.setAttribute('aria-label', labels[index]);
    return;
  }
  const alphabet = ['group', 'trio', 'edit'].includes(item.action);
  key.classList.toggle('long', item.label.length > 10);
  key.classList.toggle('extra-long', item.label.length > 15);
  face.classList.toggle('alphabet', alphabet);
  if (alphabet) face.replaceChildren(...[...item.label].map(c => span('', c)));
  else face.textContent = item.label;
  const detail = item.action === 'trio' && index === 3 ? '↓ încă o dată pentru Înapoi' : item.hint;
  hint.textContent = detail;
  const note = detail && item.action === 'group' ? 'Sugestie ' + detail : detail;
  key.setAttribute('aria-label', [labels[index], alphabet ? [...item.label].join(' ') : item.label, note].filter(Boolean).join(', '));
}

function render() {
  const text = get('text');
  if (text.textContent !== board.text) {
    text.textContent = board.text;
    const message = get('message');
    message.scrollTop = message.scrollHeight;
  }
  undo.disabled = board.atHome && !board.text && !board.history.length;
  get('step').textContent = board.title;
  keys.forEach(updateKey);
}

function select(direction) {
  const previous = board.text;
  const action = board.select(direction);
  if (!action) return;
  if (previous !== board.text) get('temporary').hidden = saveDraft('quickDraft', board.text);
  if (tone.checked && camera.input) sound.play('chained');
  render();
}

function manual(direction) {
  camera.reset();
  select(direction);
}

undo.onclick = () => {
  camera.reset();
  if (board.atHome) {
    board.select('down');
    select('left');
  } else {
    board.home();
    render();
  }
};

const camera = new Camera({
  duration: () => Number(speed.value),
  select,
  status(text, alert = false) {
    if (text !== status.textContent) status.textContent = text;
    status.classList.toggle('alert', alert);
  },
  progress(dir, progress) {
    keys.forEach(key => {
      const current = dir === key.dataset.dir;
      key.classList.toggle('active', current);
      if (current) key.style.setProperty('--hold', String(progress));
      else if (key.style.getPropertyValue('--hold')) key.style.removeProperty('--hold');
    });
  },
  setActive(active) {
    document.body.classList.toggle('live', active);
    cameraButton.classList.toggle('on', active);
    cameraButton.querySelector('span').textContent = active ? 'Oprește camera' : 'Pornește camera';
  },
});

function start(recalibrate) {
  if (tone.checked) sound.unlock();
  camera.start(recalibrate);
}

cameraButton.onclick = () => camera.pipeline ? camera.stop() : start(false);
get('settings').onclick = () => {
  camera.reset();
  get('off').hidden = !camera.pipeline;
  get('calibrate').textContent = validPoses(camera.poses) ? 'Refă calibrarea' : 'Calibrează camera';
  options.showModal();
};
options.onclose = () => {
  if (camera.input) camera.listen();
};
get('calibrate').onclick = () => {
  options.close();
  start(true);
};
get('off').onclick = () => {
  options.close();
  camera.stop();
};
speed.onchange = () => save('directionMs', Number(speed.value));
tone.onchange = () => {
  save('directionTone', tone.checked);
  if (tone.checked) {
    sound.unlock();
    sound.play('chained');
  }
};
document.addEventListener('keydown', event => {
  if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || document.hidden ||
      options.open || camera.dialog.open || !Object.hasOwn(arrows, event.key)) return;
  event.preventDefault();
  if (!event.repeat) manual(arrows[event.key]);
});

render();

// Nu schimbăm o opțiune deja deschisă dacă lista ajunge între două gesturi.
async function dictionary() {
  try {
    const response = await fetch(new URL('../vendor/ro/words.txt', import.meta.url));
    if (!response.ok) return;
    board.predictor = new Predictor((await response.text()).trim().split(/\s+/u));
    if (board.atHome && !camera.input?.held) {
      board.home();
      render();
    }
  } catch {
    // Alfabetul și vocabularul scurt sunt disponibile și fără fișier.
  }
}
dictionary();
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
