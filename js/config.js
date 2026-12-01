// Configurația de bază a aplicației.

// Crește la fiecare publicare. Aceeași valoare trebuie să fie și în sw.js (un test verifică asta).
export const VERSION = '0.1.0';
export const STAGE = 1;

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
