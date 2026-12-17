// Configurația de bază a aplicației.
import { GROUPS, COMMON } from './spelling.js';
import { FOUR_MOVEMENTS } from './movements.js';

// Crește la fiecare publicare. Aceeași valoare trebuie să fie și în sw.js (un test verifică asta).
export const VERSION = '1.3.0';
export const STAGE = 2;

// Valori implicite pentru gesturi. Duratele sunt în milisecunde.
export const GESTURE_DEFAULTS = Object.freeze({
  intentMs: 600,      // ochi închiși cel puțin atât = selecție
  pauseMs: 2000,      // cel puțin atât = pauză / reluare
  restMs: 6000,       // peste atât = odihnă: pune pauză, dar nu scoate niciodată din pauză
  cooldownMs: 800,    // după o selecție, o închidere care începe mai repede nu mai selectează
  upHoldMs: 1000,     // privit în sus ținut atât = Înapoi
  tripleGapMs: 1200,  // pauza maximă dintre cele 3 clipiri pentru CHEAMĂ
  maxGapMs: 400,      // fără date mai mult de atât în timpul unui clipit = clipitul se anulează
  faceLostMs: 600,    // fără față mai mult de atât = fața s-a pierdut
});

// Pragurile care vin din calibrare. La o calibrare nouă, reglajele manuale ale lor se șterg.
export const THRESHOLD_KEYS = Object.freeze(['closeThr', 'openThr', 'upThr', 'upDownThr', 'intentMs']);

// Setările păstrate pe dispozitiv.
export const DEFAULT_SETTINGS = Object.freeze({
  writeGesture: 'headEyes',
  quickMs: 400,
  headEyeBindings: FOUR_MOVEMENTS,
  headEyeAutoScan: false,
  scanMs: 1500,
  readOptions: false,
  autoScan: true,
  letterMode: 'direct',
  prioritizeLetters: true,
  headLeftMs: 650,
  phrasePageSize: 6,
  replyExtraMs: 1500,
  measureCommunication: false,
  headSpeakGuidance: true,
  headRightMs: 650,
  headTriggerPct: 60,
  headReleasePct: 30,
  groups: GROUPS,
  sectionOrder: ['predictions', 'letters', 'phrases', 'space', 'edit'],
  predictions: 3,
  dictionary: COMMON,
  sentenceStarters: ['Simt', 'Mi-e dor de', 'Mă gândesc la', 'Aș vrea să', 'Îmi amintesc de', 'Vreau să te întreb'],
  personalSymbols: '.,?!-',
  autoSpace: true,
  showPhrases: true,
  showNext: true,
  playTick: true,
  allowSpeak: true,
  allowSpace: true,
  allowDelete: true,
  allowClear: true,
  pauseByBlink: true,
  fontPercent: 100,
  focusColor: '#ffd400',
  focusInk: '#141200',
  bindings: { up: 'choose', down: 'next', left: 'off', right: 'off', blink: 'off' },
  holdMs: { up: 650, down: 650, left: 650, right: 650, blink: 800 },
  triggerPct: 60,
  releasePct: 30,
  eyeMode: 'both',        // 'both' | 'left' | 'right'
  targetFps: 20,          // cadre analizate pe secundă (destul pentru clipit, nu încălzește telefonul)
  delegate: 'auto',       // 'auto' | 'GPU' | 'CPU'
  cameraId: '',
  adaptiveBaseline: true, // urmărește lent pleoapele lăsate de oboseală
  volume: 0.9,
  speechRate: 0.95,
  voiceURI: '',
  tripleInPause: true,    // 3 clipiri cheamă și din pauză
  simulation: false,
  overrides: {},          // valori reglate manual; lipsă = din calibrare
});
