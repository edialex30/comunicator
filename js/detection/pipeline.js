// Leagă camera, MediaPipe, procesarea semnalului și gesturile.
// Se repară singur: repornește camera sau detecția dacă se opresc, fără să reîncarce pagina
// (o reîncărcare ar pierde permisiunea de sunet și voce, care cere o apăsare).

import { blendshapeMap, extractFeatures } from './features.js';
import { SignalProcessor } from './signal.js';
import { GestureRecognizer } from './gestures.js';
import { logError } from '../log.js';

const abs = p => new URL(p, document.baseURI).href;

function cameraError(e) {
  const name = e && e.name;
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    return { code: 'denied', message: 'Accesul la cameră a fost refuzat.' };
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') {
    return { code: 'notfound', message: 'Nu am găsit o cameră.' };
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return { code: 'busy', message: 'Camera e folosită de altă aplicație sau nu poate porni.' };
  }
  return { code: 'other', message: (e && e.message) || 'Camera nu a putut porni.' };
}

export class Pipeline {
  constructor({ video, calibration, gestureConfig, settings }) {
    this.video = video;
    this.listeners = new Map();
    this.signal = new SignalProcessor(calibration, { eyeMode: settings.eyeMode, adaptive: settings.adaptiveBaseline });
    this.gestures = new GestureRecognizer(gestureConfig, (type, d) => this.emit(type, d));
    this.targetFps = settings.targetFps || 20;
    this.delegatePref = settings.delegate || 'auto';
    this.cameraId = settings.cameraId || '';
    this.camera = { state: 'off', error: null, label: '', width: 0, height: 0 };
    this.detector = { state: 'off', delegate: null, error: null, inferMs: 0 };
    this.fps = 0;
    this.light = null;
    this.sim = null;
    this.stream = null;
    this.landmarker = null;
    this.fileset = null;
    this.vision = null;
    this.landmarks = null;
    this.lastFrame = null;
    this.lastFaceAt = 0;
    this.restarts = 0;
    this.detectErrors = 0;
    this.destroyed = false;
    this._pending = null;
    this._pendingKind = null;
    this._pendingAt = 0;
    this._lastTs = 0;
    this._lastProcessAt = 0;
    this._lastVideoTime = -1;
    this.lastVideoFrameAt = 0;
    this.lastResultAt = 0;
    this._fpsCount = 0;
    this._fpsT0 = performance.now();
    this._stableSince = performance.now();
    this._lightCanvas = document.createElement('canvas');
    this._lightCanvas.width = 64;
    this._lightCanvas.height = 48;
    this._lightCtx = this._lightCanvas.getContext('2d', { willReadFrequently: true });
    this._watch = setInterval(() => this._watchdog(), 500);
    this._lightTimer = setInterval(() => this._measureLight(), 700);
    this._onVis = () => {
      if (document.visibilityState === 'visible') this._resume();
    };
    document.addEventListener('visibilitychange', this._onVis);
  }

  // ---------- evenimente
  on(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(fn);
    return () => this.listeners.get(type)?.delete(fn);
  }

  emit(type, detail) {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const fn of set) {
      try {
        fn(detail);
      } catch (e) {
        logError(`pipeline.on.${type}`, e);
      }
    }
  }

  // ---------- configurare
  setCalibration(cal) {
    this.signal.setCalibration(cal);
  }

  setGestureConfig(cfg) {
    this.gestures.setConfig(cfg);
  }

  setOptions({ eyeMode, adaptive, targetFps } = {}) {
    this.signal.setOptions({ eyeMode, adaptive });
    if (targetFps) this.targetFps = targetFps;
  }

  get status() {
    return {
      camera: { ...this.camera },
      detector: { ...this.detector },
      fps: this.fps,
      light: this.light,
      sim: !!this.sim,
      restarts: this.restarts,
      lastFaceAt: this.lastFaceAt,
    };
  }

  // ---------- camera
  async startCamera() {
    this._stopStream();
    this.camera = { ...this.camera, state: 'starting', error: null };
    this.emit('status', this.status);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.camera = { ...this.camera, state: 'error', error: { code: 'unsupported', message: 'Browserul nu permite accesul la cameră (e nevoie de o adresă https).' } };
      this.emit('status', this.status);
      return false;
    }
    const base = { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } };
    const attempts = [];
    if (this.cameraId) attempts.push({ ...base, deviceId: { exact: this.cameraId } });
    attempts.push({ ...base, facingMode: 'user' });
    attempts.push(true);
    let lastErr = null;
    for (const video of attempts) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
        if (this.destroyed) {
          stream.getTracks().forEach(t => t.stop());
          return false;
        }
        this.stream = stream;
        const v = this.video;
        v.muted = true;
        v.playsInline = true;
        v.setAttribute('playsinline', '');
        v.srcObject = stream;
        try {
          await v.play();
        } catch {
          // pe unele telefoane pornește abia la primul cadru; paznicul reîncearcă
        }
        const track = stream.getVideoTracks()[0];
        const s = track && track.getSettings ? track.getSettings() : {};
        track?.addEventListener('ended', () => this._restartCamera('camera s-a oprit'));
        this.camera = {
          state: 'running',
          error: null,
          label: (track && track.label) || '',
          deviceId: s.deviceId || '',
          width: s.width || v.videoWidth || 0,
          height: s.height || v.videoHeight || 0,
        };
        this.cameraStartedAt = performance.now();
        this._stableSince = performance.now();
        this.lastVideoFrameAt = 0;
        this.emit('status', this.status);
        this._schedule(true);
        return true;
      } catch (e) {
        lastErr = e;
        const code = cameraError(e).code;
        if (code === 'denied') break;
      }
    }
    this.camera = { ...this.camera, state: 'error', error: cameraError(lastErr) };
    logError('camera', lastErr);
    this.emit('status', this.status);
    return false;
  }

  stopCamera() {
    this._stopStream();
    this.camera = { ...this.camera, state: 'off', error: null };
    this.emit('status', this.status);
  }

  async listCameras() {
    try {
      const devs = await navigator.mediaDevices.enumerateDevices();
      return devs.filter(d => d.kind === 'videoinput').map((d, i) => ({ id: d.deviceId, label: d.label || `Camera ${i + 1}` }));
    } catch {
      return [];
    }
  }

  _stopStream() {
    this._cancelPending();
    if (this.stream) {
      for (const t of this.stream.getTracks()) {
        try {
          t.stop();
        } catch {
          // ignorăm
        }
      }
    }
    this.stream = null;
    try {
      this.video.srcObject = null;
    } catch {
      // ignorăm
    }
  }

  _restartCamera(reason) {
    if (this.sim || this._restarting || this.destroyed) return;
    if (this.camera.error && this.camera.error.code === 'denied') return; // are nevoie de om
    this._restarting = true;
    this.restarts++;
    logError('camera.restart', reason);
    this.camera = { ...this.camera, state: 'restarting' };
    this.emit('status', this.status);
    const delay = this.restarts > 1 ? Math.min(10000, 1000 * this.restarts) : 300;
    setTimeout(async () => {
      try {
        if (!this.sim && !this.destroyed) await this.startCamera();
      } finally {
        this._restarting = false;
      }
    }, delay);
  }

  // ---------- detecția (MediaPipe se încarcă doar când e nevoie, ca simularea să meargă fără ea)
  async initDetector() {
    this.detector = { ...this.detector, state: 'loading', error: null };
    this.emit('status', this.status);
    try {
      if (!this.vision) this.vision = await import('../../vendor/mediapipe/vision_bundle.mjs');
      const { FaceLandmarker, FilesetResolver } = this.vision;
      if (!this.fileset) this.fileset = await FilesetResolver.forVisionTasks(abs('vendor/mediapipe/wasm'));
      const order = this.delegatePref === 'CPU' ? ['CPU'] : ['GPU', 'CPU'];
      let lastErr = null;
      for (const delegate of order) {
        try {
          const lm = await FaceLandmarker.createFromOptions(this.fileset, {
            baseOptions: { modelAssetPath: abs('models/face_landmarker.task'), delegate },
            canvas: delegate === 'GPU' ? document.createElement('canvas') : undefined,
            runningMode: 'VIDEO',
            numFaces: 1,
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: false,
            minFaceDetectionConfidence: 0.5,
            minFacePresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });
          const old = this.landmarker;
          this.landmarker = lm;
          if (old) {
            try {
              old.close();
            } catch {
              // ignorăm
            }
          }
          this._lastTs = 0;
          this.detectErrors = 0;
          this.detector = { state: 'ready', delegate, error: null, inferMs: 0 };
          this.detectorReadyAt = performance.now();
          this.emit('status', this.status);
          return true;
        } catch (e) {
          lastErr = e;
          logError(`detector.${delegate}`, e);
        }
      }
      throw lastErr || new Error('Detecția feței nu a putut porni.');
    } catch (e) {
      this.detector = { ...this.detector, state: 'error', error: String((e && e.message) || e) };
      this.emit('status', this.status);
      return false;
    }
  }

  async _recreateDetector(reason, forceCPU = false) {
    if (this._recreating || this.destroyed) return;
    this._recreating = true;
    logError('detector.restart', reason);
    if (forceCPU) this.delegatePref = 'CPU';
    try {
      await this.initDetector();
    } finally {
      this._recreating = false;
    }
  }

  _onDetectError(e) {
    this.detectErrors++;
    if (this.detectErrors === 1 || this.detectErrors % 50 === 0) logError('detector.frame', e);
    if (this.detectErrors >= 5) {
      this.detectErrors = 0;
      this._recreateDetector('erori repetate', this.detector.delegate === 'GPU');
    }
  }

  // ---------- bucla de cadre
  _schedule(force = false) {
    const v = this.video;
    const now = performance.now();
    if (this._pending !== null && !force && now - this._pendingAt < 1500) return;
    this._cancelPending();
    this._pendingAt = now;
    if (typeof v.requestVideoFrameCallback === 'function') {
      this._pendingKind = 'rvfc';
      this._pending = v.requestVideoFrameCallback(t => {
        this._pending = null;
        this._onVideoFrame(t);
      });
    } else {
      this._pendingKind = 'raf';
      this._pending = requestAnimationFrame(t => {
        this._pending = null;
        this._onVideoFrame(t);
      });
    }
  }

  _cancelPending() {
    if (this._pending === null) return;
    try {
      if (this._pendingKind === 'rvfc') this.video.cancelVideoFrameCallback(this._pending);
      else cancelAnimationFrame(this._pending);
    } catch {
      // ignorăm
    }
    this._pending = null;
  }

  _onVideoFrame(now) {
    if (this.destroyed || this.sim || this.camera.state !== 'running') return;
    this._schedule();
    const v = this.video;
    if (this._pendingKind === 'raf') {
      if (v.currentTime === this._lastVideoTime) return;
      this._lastVideoTime = v.currentTime;
    }
    this.lastVideoFrameAt = performance.now();
    if (!this.landmarker || this.detector.state !== 'ready' || v.readyState < 2 || !v.videoWidth) return;
    if (now - this._lastProcessAt < 1000 / this.targetFps - 4) return;
    this._lastProcessAt = now;
    const ts = Math.max(Math.round(now), this._lastTs + 1);
    this._lastTs = ts;
    let res;
    const t0 = performance.now();
    try {
      res = this.landmarker.detectForVideo(v, ts);
    } catch (e) {
      this._onDetectError(e);
      return;
    }
    const dt = performance.now() - t0;
    this.detector.inferMs = this.detector.inferMs ? this.detector.inferMs * 0.9 + dt * 0.1 : dt;
    this.detectErrors = 0;
    this.lastResultAt = performance.now();
    const lm = res && res.faceLandmarks && res.faceLandmarks[0];
    const face = !!(lm && lm.length >= 468);
    let feats = null;
    if (face) {
      const blend = blendshapeMap(res.faceBlendshapes && res.faceBlendshapes[0]);
      feats = extractFeatures(lm, blend, v.videoWidth, v.videoHeight);
    }
    this.landmarks = face ? lm : null;
    this._handle(now, face, feats);
  }

  _handle(t, face, feats) {
    let closure = null;
    let up = null;
    let values = null;
    let raw = null;
    if (face && feats) {
      const r = this.signal.process(feats, t);
      closure = r.closure;
      up = r.up;
      values = r.values;
      raw = r.rawClosure;
      this.lastFaceAt = t;
    } else {
      this.signal.noData();
    }
    this._countFps(t);
    this.gestures.update({ t, face, closure, up });
    this.lastFrame = { t, face, feats, values, closure, up, raw, gesture: this.gestures.status };
    this.emit('frame', this.lastFrame);
  }

  _countFps(t) {
    this._fpsCount++;
    const dt = t - this._fpsT0;
    if (dt >= 1000) {
      this.fps = Math.round((this._fpsCount * 1000) / dt);
      this._fpsCount = 0;
      this._fpsT0 = t;
    }
  }

  // ---------- simulare
  setSimulation(sim) {
    if (this._simTimer) {
      clearInterval(this._simTimer);
      this._simTimer = null;
    }
    this.sim = sim || null;
    this.signal.reset();
    this.gestures.reset();
    this.landmarks = null;
    if (this.sim) {
      this._simTimer = setInterval(() => {
        try {
          const t = performance.now();
          this._handle(t, true, this.sim.features(t));
        } catch (e) {
          logError('sim', e);
        }
      }, 50);
    } else if (this.camera.state === 'running') {
      this._schedule(true);
    }
    this.emit('status', this.status);
  }

  // ---------- supraveghere
  _watchdog() {
    if (this.destroyed) return;
    const now = performance.now();
    try {
      this.gestures.tick(now);
    } catch (e) {
      logError('gestures.tick', e);
    }
    if (this.sim || this.camera.state !== 'running') return;
    const track = this.stream && this.stream.getVideoTracks()[0];
    if (!track || track.readyState === 'ended') {
      this._restartCamera('camera nu mai trimite imagine');
      return;
    }
    if (document.visibilityState !== 'visible') return;
    const v = this.video;
    if (v.paused) v.play().catch(() => {});
    const last = this.lastVideoFrameAt || this.cameraStartedAt || now;
    if (now - last > 5000) {
      this._restartCamera('nu mai vin cadre');
      return;
    }
    if (now - last > 1500 || (this._pending !== null && now - this._pendingAt > 1500)) this._schedule(true);
    if (
      this.detector.state === 'ready' &&
      now - last < 1000 &&
      now - Math.max(this.lastResultAt, this.detectorReadyAt || 0) > 6000
    ) {
      this._recreateDetector('detecția nu mai răspunde');
    }
    if (now - this._stableSince > 30000) this.restarts = 0;
  }

  _measureLight() {
    if (this.destroyed || this.sim || this.camera.state !== 'running') return;
    const v = this.video;
    if (v.readyState < 2 || !v.videoWidth || document.visibilityState !== 'visible') return;
    try {
      const W = 64;
      const H = 48;
      const ctx = this._lightCtx;
      ctx.drawImage(v, 0, 0, W, H);
      const d = ctx.getImageData(0, 0, W, H).data;
      const f = this.lastFrame;
      const box = f && f.face && f.feats ? f.feats.box : null;
      const x0 = box ? Math.floor(box.x * W) : -1;
      const x1 = box ? Math.ceil((box.x + box.w) * W) : -1;
      const y0 = box ? Math.floor(box.y * H) : -1;
      const y1 = box ? Math.ceil((box.y + box.h) * H) : -1;
      let fs = 0;
      let fn = 0;
      let bs = 0;
      let bn = 0;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4;
          const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          if (box && x >= x0 && x < x1 && y >= y0 && y < y1) {
            fs += l;
            fn++;
          } else {
            bs += l;
            bn++;
          }
        }
      }
      this.light = { face: fn ? fs / fn : null, bg: bn ? bs / bn : null, all: (fs + bs) / Math.max(1, fn + bn), at: performance.now() };
    } catch {
      // unele browsere nu permit citirea imaginii; atunci nu avem avertismente de lumină
    }
  }

  _resume() {
    if (this.destroyed || this.sim) return;
    const v = this.video;
    if (v && v.paused && this.stream) v.play().catch(() => {});
    const track = this.stream && this.stream.getVideoTracks()[0];
    if (this.camera.state === 'running' && (!track || track.readyState === 'ended')) this._restartCamera('revenire din fundal');
    else if (this.camera.state === 'running') this._schedule(true);
  }

  destroy() {
    this.destroyed = true;
    clearInterval(this._watch);
    clearInterval(this._lightTimer);
    if (this._simTimer) clearInterval(this._simTimer);
    document.removeEventListener('visibilitychange', this._onVis);
    this._stopStream();
    try {
      this.landmarker?.close();
    } catch {
      // ignorăm
    }
  }
}
