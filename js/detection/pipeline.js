// Camera și MediaPipe livrează poziția ochilor și a capului.
import { blendshapeMap, extractFeatures, combineEyes } from './features.js';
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
  constructor({ video, settings }) {
    this.video = video;
    this.listeners = new Map();
    this.targetFps = settings.targetFps || 20;
    this.gaze = settings.gaze;
    this.delegatePref = settings.delegate || 'auto';
    this.cameraId = settings.cameraId || '';
    this.camera = { state: 'off', error: null, label: '', width: 0, height: 0 };
    this.detector = { state: 'off', delegate: null, error: null, inferMs: 0 };
    this.fps = 0;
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
    this._watch = setInterval(() => this._watchdog(), 500);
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
  get status() {
    return {
      camera: { ...this.camera },
      detector: { ...this.detector },
      fps: this.fps,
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
    const base = {
      width: { ideal: this.gaze ? 1280 : 640 },
      height: { ideal: this.gaze ? 720 : 480 },
      frameRate: { ideal: 30, max: 30 },
    };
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
        if (this.destroyed) return false;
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
        if (this.destroyed) return false;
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
    if (this._restarting || this.destroyed) return;
    if (this.camera.error && this.camera.error.code === 'denied') return; // are nevoie de om
    this._restarting = true;
    this.restarts++;
    logError('camera.restart', reason);
    this.camera = { ...this.camera, state: 'restarting' };
    this.emit('status', this.status);
    const delay = this.restarts > 1 ? Math.min(10000, 1000 * this.restarts) : 300;
    setTimeout(async () => {
      try {
        if (!this.destroyed) await this.startCamera();
      } finally {
        this._restarting = false;
      }
    }, delay);
  }

  // MediaPipe se încarcă doar la pornirea camerei.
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
        if (this.destroyed) return false;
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
          if (this.destroyed) { lm.close(); return false; }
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
    if (this.destroyed || this.camera.state !== 'running') return;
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
    const values = face && feats ? combineEyes(feats) : null;
    if (values) this.lastFaceAt = t;
    this._countFps(t);
    this.lastFrame = { t, face, feats, values };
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

  // ---------- supraveghere
  _watchdog() {
    if (this.destroyed) return;
    const now = performance.now();
    if (this.camera.state !== 'running') return;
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

  _resume() {
    if (this.destroyed) return;
    const v = this.video;
    if (v && v.paused && this.stream) v.play().catch(() => {});
    const track = this.stream && this.stream.getVideoTracks()[0];
    if (this.camera.state === 'running' && (!track || track.readyState === 'ended')) this._restartCamera('revenire din fundal');
    else if (this.camera.state === 'running') this._schedule(true);
  }

  destroy() {
    this.destroyed = true;
    clearInterval(this._watch);
    document.removeEventListener('visibilitychange', this._onVis);
    this._stopStream();
    try {
      this.landmarker?.close();
    } catch {
      // ignorăm
    }
  }
}
