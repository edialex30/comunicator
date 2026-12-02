import { phraseList } from './spelling.js';
import { MovementInput, headAnswerSettings } from './movements.js';

export const QUESTIONS = [
  { question: 'Mai vrei să stăm de vorbă?', keywords: 'vorbă, vorbim, conversație, povestim', replies: [
    'Mai stai puțin cu mine.', 'Aș vrea să mă odihnesc.', 'Povestește-mi tu ceva.', 'Vreau să îți spun ceva.'] },
  { question: 'Cum vrei să stea perna?', keywords: 'pernă, perna, poziția, poziție', replies: [
    'Aș vrea perna mai sus.', 'Aș vrea perna mai jos.', 'Îmi este bine așa.', 'Ajută-mă să schimb poziția.'] },
  { question: 'Vrei să ascultăm muzică?', keywords: 'muzică, muzica, melodie, melodii, ascultăm', replies: [
    'Da, pune muzică, te rog.', 'Aș prefera să fie liniște.', 'Vreau să ascult altceva.', 'Mai încet, te rog.'] },
  { question: 'Cu cine vrei să vorbim?', keywords: 'sunăm, sun, familie, cine', replies: [
    'Aș vrea să vorbesc cu familia.', 'Aș vrea să vorbesc cu tine.', 'Îți scriu eu numele.', 'Putem suna mai târziu.'] },
  { question: 'Cum este lumina?', keywords: 'lumina, lumină, becul, veioza', replies: [
    'Aș vrea mai multă lumină.', 'Aș vrea mai puțină lumină.', 'Îmi place lumina așa.', 'Poți trage perdeaua?'] },
];

const words = text => text.toLocaleLowerCase('ro').normalize('NFD').replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]+/gu) || [];
const generic = ['Spune-mi mai multe, te rog.', 'Vreau să îți răspund în cuvintele mele.', 'Poți repeta întrebarea?', 'Am nevoie de puțin timp.'];

export function questionReplies(question, library) {
  const tokens = words(question);
  const key = tokens.join(' ');
  const exact = library.find(q => words(q.question).join(' ') === key);
  if (exact) return [...exact.replies];
  // Păstrăm cele două alternative date efectiv de însoțitor, inclusiv nume noi.
  const prompt = question.trim().replace(/[?!.]+$/u, '').replace(
    /^(?:(?:tu\s+)?(?:vrei|preferi|alegi|ai prefera)|ce (?:vrei|preferi|alegi)|pe cine (?:sunăm|alegi)|ce ai prefera)\s*[,:]?\s+/iu, '');
  const alternatives = prompt.split(/\s+sau\s+/iu).map(part => part.trim());
  if (alternatives.length === 2 && alternatives.every(part => part.length && words(part).length <= 9 && words(part).join(' ') !== 'nu')) {
    const options = alternatives.map(part => part[0].toLocaleUpperCase('ro') + part.slice(1) + '.');
    return phraseList([...options, ...generic]);
  }
  const inQuestion = ' ' + key + ' ';
  let best = null, bestScore = 0;
  for (const entry of library) {
    const keys = new Set(entry.keywords.split(',').map(k => words(k).join(' ')).filter(Boolean));
    const score = [...keys].reduce((n, k) => n + (inQuestion.includes(' ' + k + ' ') ? k.length : 0), 0);
    if (score > bestScore) { best = entry; bestScore = score; }
  }
  if (best) return [...best.replies];
  return /^(vrei|preferi|este|esti|ai|mai vrei|sa|pot|putem|iti|te|ti)\b/u.test(key)
    ? ['Da.', 'Nu.', ...generic] : [...generic];
}

export function ideaMatches(prefix, phrases) {
  const key = words(prefix).join('');
  if (!key) return [];
  return phraseList(phrases).map(text => {
    const tokens = words(text);
    const initials = tokens.map(w => w[0]).join('');
    const rank = tokens.length < 2 ? 3 : initials === key ? 0
      : initials.startsWith(key) ? 1 : tokens[0].startsWith(key) ? 2 : 3;
    return { text, rank };
  }).filter(x => x.rank < 3).sort((a, b) => a.rank - b.rank).map(x => x.text);
}

// O întoarcere scurtă alege la revenirea în centru. Menținerea aceleiași
// poziții declanșează numai comanda lungă, fără a rosti replica de pe acea parte.
export class ReplyInput {
  constructor(settings, pair) {
    this.settings = headAnswerSettings(settings, 'left', 'right');
    this.input = new MovementInput(this.settings, pair);
    this.pair = pair;
    this.extraMs = settings.replyExtraMs;
    this.reset();
  }
  reset() {
    this.input.reset();
    this.pending = null;
    this.last = -Infinity;
  }
  update(frame) {
    if (!frame.face || !Number.isFinite(frame.values?.nose) || frame.t - this.last > 400) this.reset();
    this.last = frame.t;
    const direction = this.input.update(frame);
    if (direction) {
      this.pending = direction;
      this.since = frame.t;
    }
    if (!this.pending) return;
    const side = this.pending;
    if (this.input.ready) {
      this.pending = null;
      return side;
    }
    const { base, span } = this.pair[side];
    const level = (frame.values.nose - base) / span;
    if (level < 0 && Math.abs(level) >= this.settings.triggerPct / 100) { this.reset(); return; }
    if (level < this.settings.triggerPct / 100) this.since = frame.t;
    if (frame.t - this.since < this.extraMs) return;
    this.pending = null;
    return side === 'left' ? 'more' : 'write';
  }
}
