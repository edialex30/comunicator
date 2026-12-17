import { Keyboard } from './keyboard.js';
import { GazeBoard } from './gaze-board.js';
import { Camera, validPoses } from './camera.js';
import { installNetGuard } from './netguard.js';
import { load, save, readDraft, saveDraft } from './store.js';
import { Sound } from './audio.js';

installNetGuard();

const get = id => document.getElementById(id);
const board = new Keyboard(readDraft(load('quickDraft', null) === null ? 'draft' : 'quickDraft').text);
const sound = new Sound();
const options = get('options');
const mode = get('mode');
const enlarge = get('enlarge');
const speed = get('speed');
const tone = get('tone');
const undo = get('undo');
const cameraButton = get('camera');
const status = get('status');
const keys = [...document.querySelectorAll('[data-dir]')];
const gazePad = get('gaze-pad');
const gaze = new GazeBoard(gazePad, get('return'), board, manual, () => {
  if (camera.input && camera.gaze) camera.input.setLayout(gaze.layout());
});
const labels = ['Ochi sus', 'Cap stânga', 'Cap dreapta', 'Ochi jos'];
const arrows = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
const requested = new URLSearchParams(location.search).get('mod');
const savedMode = load('writingMode', 'gaze');
let currentMode = requested === 'simplu' ? 'simple' : requested === 'automat' ? 'gaze' :
  ['simple', 'directions'].includes(savedMode) ? savedMode : 'gaze';
let usingGaze = currentMode !== 'directions';
mode.value = currentMode;
enlarge.checked = load('alwaysEnlarge', false) === true;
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
  const grouped = ['group', 'trio', 'edit', 'more', 'symbols'].includes(item.action);
  face.classList.toggle('alphabet', grouped);
  if (grouped) {
    const rows = item.rows || [item.label];
    face.replaceChildren(...rows.map(row => {
      const line = span('letter-row');
      for (const char of row) line.append(span(item.direct?.includes(char) ? 'direct' : '', char));
      return line;
    }));
  } else face.textContent = item.label;
  const detail = item.action === 'trio' && index === 2 ? 'sau Înapoi' : item.hint;
  hint.textContent = detail;
  const label = grouped ? [...item.label].join(' ') : item.label;
  key.setAttribute('aria-label', [labels[index], label, detail].filter(Boolean).join(', '));
}

function instructions() {
  if (!usingGaze) return board.title;
  switch (gaze.page) {
    case 'zones':
      if (camera.input?.waitForRest) return 'Privește centrul ecranului';
      if (!board.atHome) return board.title;
      if (gaze.axes === 'xy') return 'Privește un grup';
      return gaze.axes === 'y' ? 'Privește grupul de sus sau de jos' : 'Privește în stânga sau în dreapta';
    case 'marks': return 'Alege un semn';
    case 'confirm': return 'Ștergi tot mesajul?';
    case 'paused': return 'Scriere în pauză';
    case 'zoom': return 'Alege tasta mărită';
    default:
      if (!camera.input) return currentMode === 'simple' ? 'Două zone · 5 puncte' : 'Scrie cu privirea';
      return camera.input.enlarge ? 'Privește litera pentru a o mări' : 'Privește litera până se umple bara';
  }
}

function render() {
  const text = get('text');
  if (text.textContent !== board.text) {
    text.textContent = board.text;
    const message = get('message');
    message.scrollTop = message.scrollHeight;
  }
  const atHome = usingGaze ? gaze.atHome : board.atHome;
  undo.disabled = atHome && !board.text && !board.history.length;
  undo.querySelector('span').textContent = atHome ? 'Anulează' : 'Înapoi';
  get('step').textContent = instructions();
  get('time').querySelector('span').textContent = (Number(speed.value) / 1000).toLocaleString('ro') + ' s';
  if (!usingGaze) keys.forEach(updateKey);
}

function select(id, zoom = false) {
  const previous = board.text;
  if (usingGaze) gaze.select(id, zoom);
  else if (!board.select(id)) return;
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
  if (usingGaze) return select(gaze.atHome ? 'delete' : 'back');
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
  layout: () => gaze.layout(),
  enlarge: () => enlarge.checked,
  setZones(axes) {
    gaze.setZones(axes);
    render();
  },
  select,
  status(text, alert = false) {
    if (text !== status.textContent) status.textContent = text;
    status.classList.toggle('alert', alert);
    if (usingGaze && get('step').textContent !== instructions()) get('step').textContent = instructions();
  },
  progress(dir, progress) {
    if (usingGaze) return gaze.progress(dir, progress);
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
    if (!active && usingGaze && gaze.page === 'zoom') gaze.show();
  },
});

function changeMode() {
  document.body.classList.toggle('gaze', usingGaze);
  document.querySelector('.pad').hidden = usingGaze;
  gazePad.hidden = !usingGaze;
  get('time').hidden = !usingGaze;
  board.home();
  if (usingGaze) gaze.show();
  render();
}

function start(recalibrate) {
  if (tone.checked) sound.unlock();
  if (usingGaze) gaze.show();
  camera.start(recalibrate, usingGaze, currentMode === 'simple');
}

function showControls() {
  const tracking = mode.value !== 'directions';
  const ms = load(tracking ? 'gazeMs' : 'directionMs', 400);
  speed.value = String([250, 400, 650, 900].includes(ms) ? ms : 400);
  get('speed-label').textContent = tracking ? 'Cât timp privești o tastă' : 'Cât timp menții o direcție';
  get('zoom-setting').hidden = mode.value !== 'gaze' || !!camera.model?.axes;
  get('accuracy').hidden = !tracking || !camera.model;
  if (tracking && camera.model) {
    const { errorPx, zoom, axes } = camera.model;
    get('accuracy').textContent = axes ?
      'Scrii cu ' + (axes === 'xy' ? 'patru' : 'două') + ' zone mari. Pentru a repeta o alegere, privește mijlocul și revino.' :
      'Abatere medie la cele 5 puncte de verificare · ' + errorPx +
      ' px. ' + (zoom ? 'Mărire automată pentru precizie.' : 'Selecție directă disponibilă.');
  }
  get('calibrate').textContent = (tracking ? camera.model : validPoses(camera.poses)) ?
    'Refă calibrarea' : 'Calibrează camera';
}

cameraButton.onclick = () => camera.pipeline ? camera.stop() : start(false);
get('time').onclick = get('settings').onclick = () => {
  camera.reset();
  get('off').hidden = !camera.pipeline;
  options.returnValue = '';
  showControls();
  options.showModal();
};
mode.onchange = showControls;
function applyMode(value) {
  currentMode = mode.value = value;
  usingGaze = value !== 'directions';
  save('writingMode', value);
  showControls();
  changeMode();
}
get('short').onclick = () => {
  applyMode('simple');
  camera.calibrateGaze(true);
};
get('directions').onclick = () => {
  camera.stop();
  applyMode('directions');
  start(false);
};
options.onclose = () => {
  const changed = currentMode !== mode.value;
  const restart = changed && !!camera.pipeline;
  if (changed) {
    camera.stop();
    applyMode(mode.value);
  }
  if (options.returnValue === 'off') camera.stop();
  else if (options.returnValue === 'calibrate' || restart) start(options.returnValue === 'calibrate');
  else if (camera.needsCalibration) camera.calibrateGaze();
  else if (camera.input) camera.listen();
  render();
};
get('calibrate').onclick = () => options.close('calibrate');
get('off').onclick = () => options.close('off');
speed.onchange = () => save(mode.value === 'directions' ? 'directionMs' : 'gazeMs', Number(speed.value));
enlarge.onchange = () => save('alwaysEnlarge', enlarge.checked);
tone.onchange = () => {
  save('directionTone', tone.checked);
  if (tone.checked) {
    sound.unlock();
    sound.play('chained');
  }
};
document.addEventListener('keydown', event => {
  if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || document.hidden ||
      options.open || camera.dialog.open || usingGaze || !Object.hasOwn(arrows, event.key)) return;
  event.preventDefault();
  if (!event.repeat) manual(arrows[event.key]);
});

let viewport = [window.innerWidth, window.innerHeight];
window.addEventListener('resize', () => {
  if (viewport[0] === window.innerWidth && viewport[1] === window.innerHeight) return;
  viewport = [window.innerWidth, window.innerHeight];
  if (!usingGaze) return;
  if (camera.input || camera.guide) {
    camera.calibrateGaze();
    gaze.show();
  } else if (gaze.page === 'letters') gaze.show();
  render();
});

showControls();
changeMode();

if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
