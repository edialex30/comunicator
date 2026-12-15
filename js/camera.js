import { GuidedMovementCalibration, MovementInput, validHeadPair } from './movements.js';
import { drawPreview } from './ui/preview.js';
import { load, save } from './store.js';
import { WakeLock } from './wakelock.js';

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

export function directionInput(poses, ms) {
  return new MovementInput({
    bindings: { up: 'up', left: 'left', right: 'right', down: 'down', blink: 'off' },
    holdMs: { up: ms, down: ms, left: ms, right: ms },
    triggerPct: 60, releasePct: 30, neutralMs: 70, ignoreClosed: true,
  }, poses);
}

export class Camera {
  constructor({ select, status, progress, setActive, duration }) {
    this.select = select;
    this.status = status;
    this.progress = progress;
    this.setActive = setActive;
    this.duration = duration;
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
    this.pipeline = null;
    this.serial = 0;
    document.getElementById('cancel').onclick = () => this.stop();
    this.dialog.addEventListener('cancel', event => { event.preventDefault(); this.stop(); });
    document.addEventListener('visibilitychange', () => this.reset());
    window.addEventListener('pagehide', () => this.stop());
    window.addEventListener('blur', () => this.reset());
  }

  reset() {
    this.input?.reset();
    this.guide?.interrupt();
    this.progress(null, 0);
  }

  stop() {
    this.serial++;
    clearInterval(this.watch);
    this.reset();
    this.pipeline?.destroy();
    this.pipeline = this.guide = this.input = null;
    this.wake.disable();
    this.setActive(false);
    this.dialog.close();
    this.ring.hidden = true;
    this.preview.getContext('2d')?.clearRect(0, 0, this.preview.width, this.preview.height);
    this.status('');
  }

  async start(recalibrate = false) {
    this.stop();
    const id = this.serial;
    this.counter.textContent = 'Camera frontală';
    this.title.textContent = 'Pornesc camera…';
    this.feedback.textContent = 'Permite accesul la cameră. Imaginea rămâne pe dispozitiv.';
    this.dialog.showModal();
    try {
      const { Pipeline } = await import('./detection/pipeline.js');
      if (id !== this.serial) return;
      const p = this.pipeline = new Pipeline({ video: document.getElementById('cam'), settings: { targetFps: 24 } });
      const opened = await p.startCamera();
      if (id !== this.serial) return;
      if (!opened) throw new Error(errors[p.camera.error?.code] || 'Verifică permisiunea camerei și încearcă din nou.');
      this.title.textContent = 'Pregătesc detecția feței…';
      this.feedback.textContent = 'Așază telefonul stabil, cu fața spre cameră.';
      const ready = await p.initDetector();
      if (id !== this.serial) return;
      if (!ready) throw new Error('Verifică dacă prima încărcare a aplicației s-a terminat și încearcă din nou.');
      this.wake.enable();
      this.setActive(true);
      this.lastFrame = performance.now();
      if (recalibrate || !validPoses(this.poses)) {
        this.guide = new GuidedMovementCalibration(['left', 'right', 'up', 'down']);
        this.ring.hidden = false;
        this.drawGuide();
      } else this.listen();
      p.on('frame', frame => this.frame(frame));
      this.watch = setInterval(() => {
        if (document.hidden || this.options.open || performance.now() - this.lastFrame < 400) return;
        this.reset();
        const failed = p.camera.state === 'error' || p.detector.state === 'error';
        const hint = failed ? 'Repornește camera' : 'Aștept camera…';
        if (this.guide) this.drawGuide(hint);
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
    this.input = directionInput(this.poses, this.duration());
    this.dialog.close();
    this.preview.getContext('2d')?.clearRect(0, 0, this.preview.width, this.preview.height);
    this.status('Privește înainte');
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
    if (document.hidden || this.options.open) return;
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
