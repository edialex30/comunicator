// Vocea în română, prin vocile instalate pe dispozitiv (Web Speech API).
// Dacă nu există o voce românească, nu vorbim cu o voce străină (ar fi de neînțeles):
// aplicația arată textul și explică însoțitorului cum se instalează vocea.

import { logError } from './log.js';
import { sleep, isIOS, isAndroid } from './ui/dom.js';

export class Speech {
  constructor({ rate = 0.95, voiceURI = '' } = {}) {
    this.supported = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
    this.rate = rate;
    this.volume = 1;
    this.preferredURI = voiceURI;
    this.voices = [];
    this.romanianVoices = [];
    this.voice = null;
    this.lastError = null;
    this.spoken = 0;
    this.generation = 0;
    this.ready = this._load();
  }

  async _load() {
    if (!this.supported) return;
    const get = () => {
      try {
        this.voices = speechSynthesis.getVoices() || [];
      } catch {
        this.voices = [];
      }
      this._pick();
    };
    get();
    try {
      speechSynthesis.addEventListener('voiceschanged', get);
    } catch {
      speechSynthesis.onvoiceschanged = get;
    }
    for (let i = 0; i < 20 && !this.voices.length; i++) {
      await sleep(200);
      get();
    }
  }

  _pick() {
    const ro = this.voices.filter(v => /^ro([-_]|$)/i.test(v.lang || ''));
    this.romanianVoices = ro;
    const pref = this.preferredURI && ro.find(v => v.voiceURI === this.preferredURI);
    this.voice = pref || ro.find(v => v.localService) || ro[0] || null;
  }

  setVoice(uri) {
    this.preferredURI = uri || '';
    this._pick();
  }

  get hasRomanian() {
    return !!this.voice;
  }

  get localVoice() {
    return this.voice?.localService ? this.voice : this.romanianVoices.find(v => v.localService);
  }

  // Trebuie apelată dintr-o apăsare: pe iPhone prima rostire are nevoie de un gest al cuiva.
  unlock() {
    if (!this.supported) return;
    try {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      u.lang = 'ro-RO';
      if (this.voice) u.voice = this.voice;
      speechSynthesis.speak(u);
    } catch (e) {
      logError('speech.unlock', e);
    }
  }

  // Rostește textul. Se termină întotdeauna, chiar dacă vocea se blochează (problemă cunoscută).
  async say(text, { interrupt = true, localOnly = false } = {}) {
    const voice = localOnly ? this.localVoice : this.voice;
    if (!this.supported || !voice || !text) return false;
    const generation = interrupt ? ++this.generation : this.generation;
    try {
      if (interrupt && (speechSynthesis.speaking || speechSynthesis.pending)) {
        speechSynthesis.cancel();
        await sleep(80);
      }
    } catch {
      // ignorăm
    }
    if (generation !== this.generation) return false;
    return new Promise(resolve => {
      let done = false;
      let timer = null;
      const finish = ok => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(ok);
      };
      timer = setTimeout(() => {
        if (generation !== this.generation) return finish(false);
        try {
          speechSynthesis.cancel();
        } catch {
          // ignorăm
        }
        this.lastError = 'vocea nu a terminat la timp';
        finish(false);
      }, 3000 + (text.length * 120) / Math.max(0.5, this.rate));
      try {
        const u = new SpeechSynthesisUtterance(text);
        u.voice = voice;
        u.lang = voice.lang || 'ro-RO';
        u.rate = this.rate;
        u.volume = this.volume;
        u.onend = () => {
          this.spoken++;
          finish(true);
        };
        u.onerror = e => {
          this.lastError = (e && e.error) || 'eroare';
          finish(false);
        };
        speechSynthesis.speak(u);
        if (speechSynthesis.paused) speechSynthesis.resume();
      } catch (e) {
        logError('speech.say', e);
        finish(false);
      }
    });
  }

  cancel() {
    this.generation++;
    try {
      if (this.supported) speechSynthesis.cancel();
    } catch {
      // ignorăm
    }
  }
}

export function voiceHelp() {
  if (isIOS()) {
    return 'iPhone: Configurări (Settings) → Accesibilitate → Conținut vorbit (Spoken Content) → Voci → Română → Ioana. Alegeți varianta „Îmbunătățită” (Enhanced) pentru o voce mai clară, apoi închideți și redeschideți aplicația.';
  }
  if (isAndroid()) {
    return 'Android: Setări → Accesibilitate → Ieșire text în vorbire → motor Google → limba Română. Descărcați datele vocale ca să meargă și fără internet, apoi redeschideți aplicația.';
  }
  return 'Windows: Setări → Oră și limbă → Vorbire → Adăugați voci → Română. Dacă Chrome tot nu găsește vocea, încercați Microsoft Edge (detalii în README).';
}
