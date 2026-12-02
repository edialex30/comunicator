// Punctul de pornire: leagă detecția, sunetul, vocea, ecranele și setările.
// Regula de aur: interfața nu are voie să se blocheze. Orice eroare e prinsă, notată în jurnal,
// iar partea stricată se repornește singură (fără reîncărcarea paginii).

import { VERSION, STAGE, DEFAULT_SETTINGS, GESTURE_DEFAULTS, THRESHOLD_KEYS } from './config.js';
import * as store from './store.js';
import { logError, logEvent } from './log.js';
import { installNetGuard } from './netguard.js';
import { Sound } from './audio.js';
import { Speech } from './speech.js';
import { WakeLock } from './wakelock.js';
import { DEFAULT_CALIBRATION, SIM_CALIBRATION } from './detection/signal.js';
import { Simulator } from './detection/simulator.js';
import { Indicator } from './ui/indicator.js';
import { Warnings, cameraHelp } from './ui/warnings.js';
import { Menu } from './ui/menu.js';
import { showToast } from './ui/toast.js';
import { h, fmtSec, isStandalone, canFullscreen } from './ui/dom.js';
import { createStartScreen, createHomeScreen } from './screens/start.js';
import { createCalibrationScreen } from './screens/calibration.js';
import { createTestScreen } from './screens/test.js';
import { createWritingScreen } from './screens/writing.js';
import { createWritingSettings } from './screens/writing-settings.js';
import { createMovementsScreen } from './screens/movements.js';
import { createAnswersScreen } from './screens/answers.js';
import { createGuidedCalibration, createHeadSetup, HEAD_FEATURES } from './screens/head-calibration.js';
import { createPhraseScreen } from './screens/phrase-board.js';
import { createConversationScreen } from './screens/conversation.js';
import { createMeasuresScreen } from './screens/measurements.js';
import { activeMovements, validHeadPair, writingControls } from './movements.js';

// Înainte de orice altceva: nicio cerere nu are voie să plece de pe dispozitiv.
installNetGuard();

const GESTURE_EVENTS = [
  'closeStart',
  'intentReached',
  'pauseReached',
  'restReached',
  'closeEnd',
  'select',
  'pauseToggle',
  'rest',
  'triple',
  'upStart',
  'back',
  'upEnd',
  'faceLost',
  'faceFound',
];

class UserError extends Error {}

const clone = o => JSON.parse(JSON.stringify(o));
const validCal = c => (c && c.closure && c.closure.feats && c.up && c.up.feats ? c : null);

// Valorile folosite efectiv: calibrarea, peste care se pun reglajele manuale.
function effectiveGesture(settings, cal) {
  const o = settings.overrides || {};
  const pick = (k, def) => (o[k] ?? def);
  const closeThr = pick('closeThr', cal.closure.closeThr);
  const upThr = pick('upThr', cal.up.thr);
  const pauseMs = pick('pauseMs', GESTURE_DEFAULTS.pauseMs);
  return {
    closeThr,
    openThr: Math.min(pick('openThr', cal.closure.openThr), closeThr - 0.05),
    intentMs: Math.min(pick('intentMs', cal.intentMs ?? GESTURE_DEFAULTS.intentMs), pauseMs - 200),
    pauseMs,
    restMs: Math.max(pick('restMs', GESTURE_DEFAULTS.restMs), pauseMs + 500),
    cooldownMs: pick('cooldownMs', GESTURE_DEFAULTS.cooldownMs),
    upEnabled: o.upEnabled ?? !!cal.up.enabled,
    upThr,
    upDownThr: Math.min(pick('upDownThr', cal.up.downThr), upThr - 0.05),
    upHoldMs: pick('upHoldMs', GESTURE_DEFAULTS.upHoldMs),
    tripleEnabled: o.tripleEnabled ?? true,
    tripleGapMs: pick('tripleGapMs', GESTURE_DEFAULTS.tripleGapMs),
    maxGapMs: GESTURE_DEFAULTS.maxGapMs,
    faceLostMs: GESTURE_DEFAULTS.faceLostMs,
  };
}

class App {
  constructor() {
    this.version = VERSION;
    this.stage = STAGE;
    const savedSettings = store.load('settings', {}) || {};
    this.settings = { ...clone(DEFAULT_SETTINGS), ...savedSettings };
    if (!this.settings.overrides || typeof this.settings.overrides !== 'object') this.settings.overrides = {};
    this.cals = { real: validCal(store.load('calibration', null)), sim: validCal(store.load('calibrationSim', null)) };
    this.motionCals = { real: store.load('motions', {}) || {}, sim: store.load('motionsSim', {}) || {} };
    this.headCals = { real: store.load('headPair', null), sim: store.load('headPairSim', null) };
    this.writingPoses = { real: store.load('writingPoses', {}), sim: store.load('writingPosesSim', {}) };
    if (!savedSettings.writeGesture && this.cals.real && !this.cals.real.up.enabled) this.settings.writeGesture = 'blink';
    this.calHistory = (store.load('calHistory', []) || []).filter(validCal);
    this.sound = new Sound();
    this.sound.setVolume(this.settings.volume);
    this.speech = new Speech({ rate: this.settings.speechRate, voiceURI: this.settings.voiceURI });
    this.speech.volume = this.settings.volume;
    this.wake = new WakeLock();
    this.simulator = new Simulator();
    this.paused = false;
    this.started = false;
    this.starting = false;
    this.pipeline = null;
    this.mode = 'start';
    this.writingKind = 'free';
    this.replyRound = null;
    this.current = null;
    this._frameErrors = 0;
    this.screenEl = document.getElementById('screen');
    this.indicator = new Indicator(document.getElementById('indicator'), this);
    this.warnings = new Warnings(document.getElementById('warnings'), this);
    this.menu = new Menu(this);
    this._installGlobalHandlers();
    this._installKeys();
    this._installSimPad();
  }

  get simMode() {
    return !!this.settings.simulation;
  }

  activeCalibration() {
    if (this.simMode) return this.cals.sim || SIM_CALIBRATION;
    return this.cals.real || DEFAULT_CALIBRATION;
  }

  gestureConfig() {
    const cfg = effectiveGesture(this.settings, this.activeCalibration());
    if (this.mode === 'write') {
      cfg.tripleEnabled = false;
      cfg.cooldownMs = this.settings.overrides.cooldownMs ?? 0;
    }
    return cfg;
  }

  writingCalibrated() {
    if (['headEyes', 'custom'].includes(this.settings.writeGesture)) {
      const ids = activeMovements(writingControls(this.settings));
      const samples = this.writingSamples();
      return ids.length > 0 && ids.every(id => Number.isFinite(samples?.[id]?.span) && samples[id].span !== 0);
    }
    const cal = this.activeCalibration();
    return this.settings.writeGesture === 'gaze'
      ? cal.up.enabled && this.gestureConfig().upEnabled
      : !cal.gazeOnly && (this.simMode || !!this.cals.real);
  }

  motionSamples() {
    return this.motionCals[this.simMode ? 'sim' : 'real'];
  }

  writingSamples() {
    return this.settings.writeGesture === 'headEyes' ? this.writingPoses[this.simMode ? 'sim' : 'real'] : this.motionSamples();
  }

  saveWritingPoses(poses) {
    this.writingPoses[this.simMode ? 'sim' : 'real'] = poses;
    return store.save(this.simMode ? 'writingPosesSim' : 'writingPoses', poses);
  }

  headPair() {
    return this.headCals[this.simMode ? 'sim' : 'real'];
  }

  saveHeadPair(pair) {
    this.headCals[this.simMode ? 'sim' : 'real'] = pair;
    return store.save(this.simMode ? 'headPairSim' : 'headPair', pair);
  }

  headFeature(screen = this.mode) {
    return HEAD_FEATURES.find(f => [f.setup, f.active, f.calibration].includes(screen));
  }

  saveMotionSamples() {
    return store.save(this.simMode ? 'motionsSim' : 'motions', this.motionSamples());
  }

  writingDestination() {
    if (this.writingCalibrated()) return 'write';
    return 'calibration';
  }

  applyConfig() {
    const p = this.pipeline;
    if (!p) return;
    const cal = this.activeCalibration();
    if (p.signal.cal !== cal) p.setCalibration(cal);
    p.setOptions({ eyeMode: this.settings.eyeMode, adaptive: this.settings.adaptiveBaseline, targetFps: this.settings.targetFps });
    p.setGestureConfig(this.gestureConfig());
  }

  saveSettings() {
    return store.save('settings', this.settings);
  }

  setOverride(key, value) {
    if (value == null) delete this.settings.overrides[key];
    else this.settings.overrides[key] = value;
    this.saveSettings();
    this.applyConfig();
  }

  clearOverrides() {
    this.settings.overrides = {};
    this.saveSettings();
    this.applyConfig();
  }

  saveCalibration(cal) {
    const c = { ...cal };
    delete c.alternative;
    if (this.simMode) {
      this.cals.sim = c;
      store.save('calibrationSim', c);
    } else {
      this.cals.real = c;
      store.save('calibration', c);
      this.calHistory = [c, ...this.calHistory.filter(x => x.createdAt !== c.createdAt)].slice(0, 5);
      store.save('calHistory', this.calHistory);
    }
    if (c.eyeMode) this.settings.eyeMode = c.eyeMode;
    // Pragurile reglate manual țin de calibrarea veche.
    for (const k of THRESHOLD_KEYS) delete this.settings.overrides[k];
    if (c.gazeOnly) delete this.settings.overrides.upEnabled;
    this.saveSettings();
    this.applyConfig();
    this.current?.onCalibrationChanged?.();
  }

  useCalibration(cal) {
    this.saveCalibration(cal);
    showToast('Am revenit la calibrarea aleasă.');
  }

  // ---------- pornire
  // Apelată direct din apăsarea unui buton: sunetul și vocea se deblochează înainte de orice „await”.
  start({ simulation = false, target = 'write' } = {}) {
    this.sound.unlock();
    this.speech.unlock();
    if (!simulation) this._requestFullscreen();
    return this._start(simulation, target);
  }

  async _start(simulation, target) {
    if (this.starting) return;
    this.starting = true;
    const status = (text, err) => this.current?.setStatus?.(text, err);
    try {
      if (this.settings.simulation !== simulation) {
        this.settings.simulation = simulation;
        this.saveSettings();
      }
      this.indicator.setSim(simulation);
      this.wake.enable();
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      if (!this.pipeline) {
        status('Pornesc…');
        const { Pipeline } = await import('./detection/pipeline.js');
        this.pipeline = new Pipeline({
          video: document.getElementById('cam'),
          calibration: this.activeCalibration(),
          gestureConfig: this.gestureConfig(),
          settings: this.settings,
        });
        this._wirePipeline();
      }
      const p = this.pipeline;
      if (simulation) {
        p.stopCamera();
        p.setSimulation(this.simulator);
      } else {
        p.setSimulation(null);
        if (p.camera.state !== 'running') {
          status('Pornesc camera… Dacă apare o întrebare, apăsați „Permite”.');
          if (!(await p.startCamera())) {
            const e = p.camera.error || { code: 'other', message: 'Camera nu a pornit.' };
            throw new UserError(`${e.message} ${cameraHelp(e.code)}`);
          }
        }
        if (p.detector.state !== 'ready') {
          status('Încarc detecția feței… Prima dată poate dura până la 30 de secunde.');
          if (!(await p.initDetector())) throw new UserError(`Detecția feței nu a pornit: ${p.detector.error || 'eroare necunoscută'}.`);
        }
      }
      this.applyConfig();
      this.started = true;
      this._updateSimPad();
      const head = this.headFeature(target);
      if (head) {
        this.show(target === head.calibration || !validHeadPair(this.headPair()) ? head.calibration : head.active);
        return;
      }
      if (this.settings.writeGesture === 'headEyes') {
        this.show(this.writingDestination());
        return;
      }
      if (!this.speech.hasRomanian) {
        await this.speech.ready;
      }
      this.show(this.writingDestination());
      if (!this.speech.hasRomanian) showToast('Nu există voce românească pe acest dispozitiv. Vedeți Diagnostic pe ecranul de test.', 6000, 'bad');
    } catch (e) {
      logError('start', e);
      this.stopCapture();
      status(e instanceof UserError ? e.message : `Nu am putut porni: ${(e && e.message) || e}`, true);
    } finally {
      this.starting = false;
    }
  }

  setSimulation(on) {
    const head = this.headFeature();
    this.replyRound = null;
    if (this.writingKind === 'reply') this.writingKind = 'free';
    this.simulator.release();
    this.settings.simulation = !!on;
    this.saveSettings();
    this.started = false;
    this._updateSimPad();
    this.show(head?.setup || this.writingSetup());
    return this.start({ simulation: !!on, target: head?.active || 'write' });
  }

  _wirePipeline() {
    const p = this.pipeline;
    p.on('frame', f => {
      this.indicator.update(f);
      const cur = this.current;
      if (!cur || !cur.onFrame) return;
      try {
        cur.onFrame(f);
        this._frameErrors = 0;
      } catch (e) {
        this._screenError(e);
      }
    });
    p.on('status', s => {
      try {
        this.current?.onStatus?.(s);
      } catch (e) {
        logError('status', e);
      }
    });
    for (const type of GESTURE_EVENTS) p.on(type, d => this._onGesture(type, d));
  }

  // Un ecran care dă erori la fiecare cadru e reconstruit; dacă tot nu merge, mergem la test.
  _screenError(e) {
    this._frameErrors++;
    if (this._frameErrors === 1) logError(`ecran.${this.mode}`, e);
    if (this._frameErrors > 30) {
      this._frameErrors = 0;
      this._rebuilt = (this._rebuilt || 0) + 1;
      this.show(this._rebuilt > 2 ? 'test' : this.mode);
    }
  }

  // ---------- gesturi
  _onGesture(type, d) {
    try {
      if (!this.started || this.mode === 'calibration' || this.headFeature()) return;
      if (this.menu.isOpen || document.hidden || ['movements', 'writingCalibration', 'writingSettings'].includes(this.mode)) return;
      if (this.mode === 'write') {
        this.current?.onGesture?.(type, d);
        if (this.settings.writeGesture === 'blink' && this.settings.pauseByBlink && this.writingCalibrated()) {
          if (type === 'pauseToggle') this.setPaused(!this.paused, 'clipit lung');
          if (type === 'rest') this.setPaused(true, 'odihnă');
        }
        return;
      }
      const paused = this.paused;
      switch (type) {
        case 'intentReached':
          if (!paused) this.sound.play(d.chained ? 'chained' : 'caught');
          break;
        case 'pauseReached':
          this.sound.play(paused ? 'resume' : 'pause');
          break;
        case 'pauseToggle':
          this.setPaused(!paused, 'clipit lung');
          break;
        case 'rest':
          if (!paused) this.setPaused(true, 'ochi închiși mult timp');
          break;
        case 'back':
          if (paused) return;
          this.sound.play('back');
          break;
        case 'triple':
          if (paused && !this.settings.tripleInPause) return;
          this.sound.play('triple');
          showToast('Test · 3 clipiri recunoscute', 3000);
          break;
        case 'select':
          if (paused) return;
          break;
        default:
          break;
      }
      this._logGesture(type, d);
      this.current?.onGesture?.(type, d);
    } catch (e) {
      logError(`gest.${type}`, e);
    }
  }

  _logGesture(type, d) {
    const ign = this.paused ? ' (în pauză: ignorat)' : '';
    if (type === 'closeEnd') {
      const s = fmtSec(d.ms);
      const text = {
        natural: `clipit natural · ${s}`,
        select: `SELECȚIE · ochi închiși ${s}${ign}`,
        chained: `ținut prea repede după o selecție · ${s} (ignorat)`,
        triple: '3 clipiri rapide recunoscute',
        pause: `ochi închiși ${s} → ${this.paused ? 'REIA' : 'PAUZĂ'}`,
        rest: `ochi închiși ${s} → odihnă (pauză)`,
        cancel: 'clipit anulat: fața s-a pierdut',
      }[d.result];
      if (text) logEvent(d.result, text, d);
    } else if (type === 'back') logEvent('back', `privit în sus → ÎNAPOI${ign}`);
    else if (type === 'faceLost') logEvent('face', 'fața nu se mai vede');
    else if (type === 'faceFound') logEvent('face', 'fața se vede din nou');
  }

  setPaused(p, reason) {
    if (this.paused === p) return;
    this.paused = p;
    logEvent(p ? 'pause' : 'resume', p ? `PAUZĂ (${reason})` : `REIA (${reason})`);
    this.indicator.setPaused(p);
    document.body.classList.toggle('is-paused', p);
    try {
      this.current?.onPause?.(p);
    } catch (e) {
      logError('pauză', e);
    }
  }

  togglePauseManual() {
    this.setPaused(!this.paused, 'însoțitor');
    this.sound.play(this.paused ? 'pause' : 'resume');
  }

  async testVoice() {
    this.speech.unlock();
    await this.speech.ready;
    if (!this.speech.hasRomanian) {
      showToast('Nu există voce românească pe acest dispozitiv. Vedeți Diagnostic.', 5000, 'bad');
      return;
    }
    const ok = await this.speech.say('Bună ziua. Aceasta este vocea aplicației.');
    if (!ok) showToast(`Vocea nu a mers: ${this.speech.lastError || 'eroare'}`, 4000, 'bad');
  }

  // ---------- ecrane
  writingSetup() {
    if (this.writingKind === 'personal') return 'personalStart';
    return this.writingKind === 'idea' ? 'ideaStart' : 'start';
  }

  openFeature(name) {
    if (this.starting) return;
    this.replyRound = null;
    this.writingKind = ({ personalStart: 'personal', ideaStart: 'idea' })[name] || 'free';
    const head = this.headFeature(name);
    if (!head) return this.openWithoutCamera(name);
    this.setPaused(false, 'însoțitor');
    this.simulator.release();
    this.show(this.started && validHeadPair(this.headPair()) ? head.active : head.setup);
  }

  openWritingSettings(editPhrases = false) {
    if (this.starting || this.mode === 'writingSettings') return;
    this.writingReturn = this.mode;
    this.editPhrases = editPhrases;
    this.show('writingSettings');
  }

  stopCapture() {
    this.pipeline?.destroy();
    this.pipeline = null;
    this.simulator.release();
    this.started = false;
    this.indicator.setSim(false);
    this.indicator.setCameraOff();
    this._updateSimPad();
  }

  openWithoutCamera(name) {
    if (this.starting) return;
    this.sound.unlock();
    this.speech.unlock();
    this.wake.enable();
    this.stopCapture();
    this.setPaused(false, 'însoțitor');
    this.show(name);
  }

  show(name) {
    if (name === 'calibration' && this.settings.writeGesture === 'custom') name = 'movements';
    if (name === 'calibration' && this.settings.writeGesture === 'headEyes') name = 'writingCalibration';
    try {
      this.current?.unmount?.();
    } catch (e) {
      logError('ieșire ecran', e);
    }
    this.current = null;
    this.screenEl.replaceChildren();
    this.mode = name;
    if (this.pipeline) {
      this.pipeline.gestures.reset();
      this.pipeline.setGestureConfig(this.gestureConfig());
    }
    document.body.dataset.screen = name;
    try {
      const head = this.headFeature(name);
      let scr;
      if (name === 'home') scr = createHomeScreen(this);
      else if (head?.setup === name) scr = createHeadSetup(this, head);
      else if (name === 'headAnswers') scr = createAnswersScreen(this);
      else if (name === 'phraseBoard') scr = createPhraseScreen(this);
      else if (name === 'conversation') scr = createConversationScreen(this);
      else if (name === 'measures') scr = createMeasuresScreen(this);
      else if (head?.calibration === name || name === 'writingCalibration') scr = createGuidedCalibration(this, name === 'writingCalibration');
      else if (name === 'calibration') scr = createCalibrationScreen(this);
      else if (name === 'movements') scr = createMovementsScreen(this);
      else if (name === 'test') scr = createTestScreen(this);
      else if (name === 'write') scr = createWritingScreen(this);
      else if (name === 'writingSettings') scr = createWritingSettings(this);
      else scr = createStartScreen(this);
      this.screenEl.append(scr.el);
      scr.mount?.();
      this.current = scr;
      this._frameErrors = 0;
    } catch (e) {
      logError(`ecran.${name}`, e);
      if (name === 'calibration') return this.show('test');
      if (name === 'test') return this.show('start');
      this.screenEl.replaceChildren(h('p', { class: 'fatal' }, 'Eroare la afișare. Reîncărcați aplicația.'));
    }
    this.menu.close();
    this._updateSimPad();
    window.scrollTo(0, 0);
  }

  _requestFullscreen() {
    if (!canFullscreen() || document.fullscreenElement || isStandalone()) return;
    try {
      document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    } catch {
      // nesuportat
    }
  }

  toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else this._requestFullscreen();
  }

  // ---------- intrări
  _installGlobalHandlers() {
    window.addEventListener('error', e => logError('fereastră', e.error || e.message));
    window.addEventListener('unhandledrejection', e => logError('promisiune', e.reason));
    // O atingere a însoțitorului repornește sunetul, dacă telefonul l-a oprit (apel, fundal).
    document.addEventListener(
      'pointerdown',
      () => {
        if (this.started && !this.sound.running) this.sound.unlock();
      },
      { passive: true, capture: true },
    );
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.started && this.sound.ctx) this.sound.ctx.resume().catch(() => {});
    });
  }

  _installKeys() {
    window.addEventListener('keydown', e => {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if ((this.menu.isOpen || this.mode === 'writingSettings') && e.key !== 'Escape') return;
      const space = e.code === 'Space' || e.key === ' ';
      if (this.started && this.simMode) {
        if (space) {
          e.preventDefault();
          if (!e.repeat) this.simulator.setClosed(true);
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (!e.repeat) this.simulator.setUp(true);
          return;
        }
        const motion = { ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
        if (motion && (['custom', 'headEyes'].includes(this.settings.writeGesture) || this.headFeature())) {
          e.preventDefault();
          this.simulator[motion] = true;
          return;
        }
        if (e.key === 'p' || e.key === 'P') {
          if (!e.repeat) this.togglePauseManual();
          return;
        }
      } else if (this.started && space) {
        e.preventDefault();
        if (!e.repeat) this.togglePauseManual();
        return;
      }
      if (e.repeat) return;
      if ((e.key === 'r' || e.key === 'R') && this.started) this.show(this.headFeature()?.calibration || 'calibration');
      else if ((e.key === 't' || e.key === 'T') && this.started) this.show('test');
      else if (e.key === 'Escape') {
        if (this.menu.isOpen) this.menu.close();
        else this.current?.onEscape?.();
      }
    });
    window.addEventListener('keyup', e => {
      if (!(this.started && this.simMode)) return;
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        this.simulator.setClosed(false);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.simulator.setUp(false);
      } else {
        const motion = { ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
        if (motion) this.simulator[motion] = false;
      }
    });
    window.addEventListener('blur', () => this.simulator.release());
  }

  _installSimPad() {
    const pad = document.getElementById('sim-pad');
    const mk = (label, cls, on, off) => {
      const b = h('button', { class: `sim-btn ${cls}`, type: 'button' }, label);
      const up = () => {
        if (!b.classList.contains('on')) return;
        b.classList.remove('on');
        off();
      };
      b.addEventListener('pointerdown', e => {
        e.preventDefault();
        try {
          b.setPointerCapture(e.pointerId);
        } catch {
          // ignorăm
        }
        b.classList.add('on');
        on();
      });
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('lostpointercapture', up);
      b.addEventListener('contextmenu', e => e.preventDefault());
      return b;
    };
    pad.append(
      mk('ȚINE APĂSAT = ochi închiși', 'sim-close', () => this.simulator.setClosed(true), () => this.simulator.setClosed(false)),
      mk('⬆ privit în sus', 'sim-up', () => this.simulator.setUp(true), () => this.simulator.setUp(false)),
    );
    for (const [id, label] of [['down', '↓ Ochi'], ['left', '← Cap'], ['right', 'Cap →']]) {
      pad.append(mk(label, 'sim-extra sim-' + id, () => { this.simulator[id] = true; }, () => { this.simulator[id] = false; }));
    }
  }

  _updateSimPad() {
    const feature = this.headFeature();
    const head = !!feature && this.mode !== feature.setup;
    const on = this.started && this.simMode && (head || ['test', 'write', 'calibration', 'writingCalibration', 'movements'].includes(this.mode));
    document.getElementById('sim-pad').hidden = !on;
    document.body.classList.toggle('sim-on', on);
    document.body.classList.toggle('sim-custom', on && ['custom', 'headEyes'].includes(this.settings.writeGesture));
    document.body.classList.toggle('sim-head', on && head);
  }
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (location.protocol !== 'https:' && !local) return;
  navigator.serviceWorker.register('sw.js').catch(e => logError('offline', e));
}

const app = new App();
window.__comunicator = app; // pentru depanare din consolă
app.show('home');
registerServiceWorker();
