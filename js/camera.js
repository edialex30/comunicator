import { GuidedMovementCalibration, MovementInput, validHeadPair } from './movements.js';
import { drawPreview } from './ui/preview.js';
import { load, save } from './store.js';
import { WakeLock } from './wakelock.js';
import { GazeCalibration, readEyes } from './detection/gaze.js';
import { GazeInput } from './detection/fixation.js';
import { DoubleBlinkInput } from './detection/double-blink.js';

const instructions = {
  center: 'Privește drept înainte',
  left: 'Întoarce capul spre stânga',
  right: 'Întoarce capul spre dreapta',
  up: 'Privește în sus',
  down: 'Privește în jos',
};
const cues = { left: '←', right: '→', up: '↑', down: '↓' };
const errors = {
  denied: 'Permite accesul la cameră în setările browserului și încearcă din nou.',
  unsupported: 'Pentru cameră, deschide aplicația la o adresă HTTPS.',
  notfound: 'Nu am găsit camera pe acest dispozitiv.',
  busy: 'Închide celelalte aplicații care folosesc camera și încearcă din nou.',
};

export function validPoses(p) {
  return validHeadPair(p) && ['up', 'down'].every(id => {
    const sample = p[id];
    if (!sample || !Number.isFinite(sample.base) || !Number.isFinite(sample.span)) return false;
    if (sample.key === 'iris') return id === 'up' ? sample.span > 0 : sample.span < 0;
    return sample.key === (id === 'up' ? 'bsUp' : 'bsDown') && sample.span > 0;
  });
}

export function directionInput(poses, gapMs) {
  const tracker = new MovementInput({
    bindings: { up: 'up', left: 'left', right: 'right', down: 'down', blink: 'off' },
    triggerPct: 60, releasePct: 30, neutralMs: 70,
  }, poses);
  return new DoubleBlinkInput(tracker, gapMs);
}

export class Camera {
  constructor({ select, status, progress, setActive, blinkGap, layout, enlarge, setZones }) {
    this.select = select;
    this.status = status;
    this.progress = progress;
    this.setActive = setActive;
    this.blinkGap = blinkGap;
    this.layout = layout;
    this.enlarge = enlarge;
    this.setZones = setZones;
    this.poses = load('writingPoses', null);
    this.wake = new WakeLock();
    this.dialog = document.getElementById('setup');
    this.options = document.getElementById('options');
    this.counter = document.getElementById('counter');
    this.title = document.getElementById('instruction');
    this.feedback = document.getElementById('feedback');
    this.ring = document.getElementById('ring');
    this.preview = document.getElementById('preview');
    this.cue = document.getElementById('cue');
    this.target = document.getElementById('target');
    this.retry = document.getElementById('retry');
    this.simpleButton = document.getElementById('short');
    this.directionsButton = document.getElementById('directions');
    this.retry.onclick = () => this.calibrateGaze();
    this.pipeline = null;
    this.serial = 0;
    document.getElementById('cancel').onclick = () => this.stop();
    this.dialog.addEventListener('cancel', event => { event.preventDefault(); this.stop(); });
    document.addEventListener('visibilitychange', () => this.reset());
    window.addEventListener('pagehide', () => this.stop());
    window.addEventListener('blur', () => { this.blurred = true; this.reset(); });
    window.addEventListener('focus', () => { this.blurred = false; });
  }

  reset() {
    this.input?.reset(400);
    this.guide?.interrupt();
    this.warmSince = null;
    this.badSince = null;
    this.progress(null, 0);
  }

  stop() {
    this.serial++;
    clearInterval(this.watch);
    this.reset();
    this.pipeline?.destroy();
    this.pipeline = this.guide = this.input = this.model = null;
    this.setZones(null);
    this.warming = this.needsCalibration = false;
    this.wake.disable();
    this.setActive(false);
    this.dialog.close();
    this.dialog.classList.remove('tracking', 'lower');
    this.target.hidden = this.retry.hidden = this.ring.hidden = true;
    this.simpleButton.hidden = this.directionsButton.hidden = true;
    this.preview.getContext('2d')?.clearRect(0, 0, this.preview.width, this.preview.height);
    this.status('');
  }

  async start(recalibrate = false, gaze = false, short = false) {
    this.stop();
    this.gaze = gaze;
    this.short = short;
    const id = this.serial;
    this.counter.textContent = 'Camera frontală';
    this.title.textContent = 'Pornesc camera…';
    this.feedback.textContent = 'Permite accesul la cameră. Imaginea rămâne pe dispozitiv.';
    this.dialog.showModal();
    try {
      const { Pipeline } = await import('./detection/pipeline.js');
      if (id !== this.serial) return;
      const p = this.pipeline = new Pipeline({
        video: document.getElementById('cam'), settings: { gaze, targetFps: gaze ? 30 : 24 },
      });
      const opened = await p.startCamera();
      if (id !== this.serial) return;
      if (!opened) throw new Error(errors[p.camera.error?.code] || 'Verifică permisiunea camerei și încearcă din nou.');
      this.title.textContent = 'Pregătesc detecția feței…';
      this.feedback.textContent = 'Așază dispozitivul stabil, cu fața spre cameră.';
      const ready = await p.initDetector();
      if (id !== this.serial) return;
      if (!ready) throw new Error('Verifică dacă prima încărcare a aplicației s-a terminat și încearcă din nou.');
      this.wake.enable();
      this.setActive(true);
      this.lastFrame = performance.now();
      if (gaze) this.calibrateGaze();
      else if (recalibrate || !validPoses(this.poses)) {
        this.guide = new GuidedMovementCalibration(['left', 'right', 'up', 'down']);
        this.ring.hidden = false;
        this.drawGuide();
      } else this.listen();
      p.on('frame', frame => this.frame(frame));
      this.watch = setInterval(() => {
        if (document.hidden || this.options.open || !this.retry.hidden || performance.now() - this.lastFrame < 400) return;
        this.reset();
        const failed = p.camera.state === 'error' || p.detector.state === 'error';
        const hint = failed ? 'Repornește camera' : 'Aștept camera…';
        if (this.gaze && this.dialog.open) this.feedback.textContent = hint;
        else if (this.guide) this.drawGuide(hint);
        else this.status(hint, true);
      }, 200);
    } catch (e) {
      if (id !== this.serial) return;
      this.stop();
      this.counter.textContent = 'Cameră oprită';
      this.title.textContent = 'Camera nu a pornit';
      this.feedback.textContent = e.message;
      this.dialog.showModal();
    }
  }

  listen() {
    this.guide = null;
    if (this.gaze) {
      this.setZones(this.model.axes);
      this.input = new GazeInput(this.model, this.blinkGap(), this.enlarge());
      this.input.setLayout(this.layout());
    } else this.input = directionInput(this.poses, this.blinkGap());
    this.dialog.close();
    this.preview.getContext('2d')?.clearRect(0, 0, this.preview.width, this.preview.height);
    this.status(this.gaze ? '' : 'Privește înainte');
  }

  calibrateGaze(short = this.short) {
    this.reset();
    this.short = short;
    this.dialog.classList.remove('tracking', 'lower');
    this.target.hidden = true;
    this.input = this.model = this.guide = null;
    this.setZones(null);
    this.needsCalibration = this.options.open;
    if (this.needsCalibration) return;
    this.warming = true;
    this.ring.hidden = false;
    this.retry.hidden = this.simpleButton.hidden = this.directionsButton.hidden = true;
    this.ring.style.setProperty('--progress', '0%');
    this.counter.textContent = short ? 'Două zone · 5 puncte' : 'Calibrarea privirii';
    this.title.textContent = 'Privește punctul albastru când apare';
    this.cue.textContent = '2';
    this.feedback.textContent = 'Ține capul drept și camera fixă.';
    if (!this.dialog.open) this.dialog.showModal();
  }

  drawTarget() {
    const guide = this.guide;
    const { x, y } = guide.target;
    if (this.drawn !== guide.index) {
      this.drawn = guide.index;
      this.dialog.classList.toggle('lower', y < .4);
      this.counter.textContent = guide.retry !== null ? 'Reverificăm un singur punct' :
        (guide.checking ? 'Verificare' : 'Calibrare') + ' · ' + (guide.index + 1) + ' din ' + guide.targets.length;
      this.title.textContent = 'Privește punctul albastru';
      this.target.style.left = x * 100 + '%';
      this.target.style.top = y * 100 + '%';
    }
    this.target.style.setProperty('--progress', Math.round(guide.progress * 100) + '%');
    const hint = guide.hint || 'Ține capul nemișcat';
    if (this.feedback.textContent !== hint) this.feedback.textContent = hint;
  }

  gazeFrame(frame) {
    if (this.warming) {
      drawPreview(this.preview, this.pipeline, frame);
      const { eyes, hint } = readEyes(frame);
      if (!eyes) this.warmSince = null;
      else this.warmSince ??= frame.t;
      const elapsed = this.warmSince === null ? 0 : frame.t - this.warmSince;
      this.cue.textContent = elapsed < 900 ? '2' : '1';
      const text = hint || 'Ține capul drept și camera fixă.';
      if (this.feedback.textContent !== text) this.feedback.textContent = text;
      this.ring.style.setProperty('--progress', Math.min(100, elapsed / 18) + '%');
      if (elapsed < 1800) return;
      this.warming = false;
      this.ring.hidden = true;
      this.preview.getContext('2d')?.clearRect(0, 0, this.preview.width, this.preview.height);
      this.guide = new GazeCalibration(this.layout(), this.short);
      this.drawn = -1;
      this.dialog.classList.add('tracking');
      this.target.hidden = false;
      return this.drawTarget();
    }
    if (this.guide) {
      this.guide.update(frame);
      if (!this.guide.done) return this.drawTarget();
      const { result, fallback, problem } = this.guide;
      this.model = result || fallback;
      this.guide = null;
      this.dialog.classList.remove('tracking', 'lower');
      this.target.hidden = true;
      if (this.model) return this.listen();
      this.counter.textContent = 'Scrierea cu privirea este oprită';
      this.title.textContent = 'Camera nu a putut separa zonele';
      this.feedback.textContent = problem;
      this.simpleButton.hidden = this.short;
      this.directionsButton.hidden = false;
      this.retry.classList.toggle('primary', this.short);
      this.retry.textContent = this.short ? 'Repetă cele 5 puncte' : 'Repetă calibrarea completă';
      this.retry.hidden = false;
      return;
    }
    const input = this.input;
    if (!input) return;
    const id = input.update(frame);
    this.progress(input.held, input.progress);
    if (id) this.select(id, input.zoom);
    // Nu afișăm avertismente intermitente la fiecare clipire.
    if (!input.hint) this.badSince = null;
    else this.badSince ??= frame.t;
    if (!input.hint || frame.t - this.badSince > 350) this.status(input.hint || '', !!input.hint);
  }

  drawGuide(hint) {
    const { step, steps, last, progress } = this.guide;
    if (this.title.textContent !== instructions[step]) {
      this.counter.textContent = 'Calibrare · ' + (steps.indexOf(step) + 1) + ' din ' + steps.length;
      this.title.textContent = instructions[step];
    }
    const feedback = hint || (!Number.isFinite(last) ? 'Aștept să văd fața' :
      step === 'center' || progress > 0 ? 'Menține poziția' : ['up', 'down'].includes(step) ? 'Ține capul drept' : 'Mișcă ușor capul');
    if (feedback !== this.feedback.textContent) this.feedback.textContent = feedback;
    this.ring.style.setProperty('--progress', Math.round(progress * 100) + '%');
    this.cue.textContent = cues[step] || String(Math.max(1, Math.ceil(3 * (1 - progress))));
  }

  frame(frame) {
    this.lastFrame = performance.now();
    if (document.hidden || this.options.open || this.blurred) return;
    if (this.gaze) return this.gazeFrame(frame);
    if (this.guide) {
      drawPreview(this.preview, this.pipeline, frame, false);
      this.guide.update(frame);
      if (this.guide.step !== 'done') return this.drawGuide();
      this.poses = this.guide.pair;
      save('writingPoses', this.poses);
      this.listen();
      return;
    }
    const input = this.input;
    const dir = input.update(frame);
    if (dir) this.select(dir);
    this.progress(input.held, input.progress);
    if (!frame.face) this.status('Nu văd fața', true);
    else if (!input.ready) this.status('Revino la mijloc');
    else this.status('Cameră activă');
  }
}
