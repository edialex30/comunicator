// Verificăm separat pleoapele. Media celor doi ochi ar putea transforma
// închiderea unui singur ochi într-o clipire. La redeschidere folosim un
// prag diferit, ca o pleoapă în mișcare să nu declanșeze două clipiri.
function eyelid(score, ear, baseline) {
  const hasScore = Number.isFinite(score);
  const hasEar = Number.isFinite(ear) && ear >= 0;
  if (!hasScore && !hasEar) return 'missing';
  const narrow = hasEar && ear < Math.min(.15, baseline * .55);
  if ((hasScore && score >= .52) || (hasEar && ear <= .085) ||
      (narrow && (!hasScore || score >= .25))) return 'closed';
  if ((!hasScore || score <= .38) && (!hasEar || ear >= Math.max(.095, baseline * .65))) return 'open';
  return 'moving';
}

function adaptOpen(base, ear) {
  if (!Number.isFinite(ear)) return base;
  return base ? .9 * base + .1 * ear : ear;
}

// Urmărirea indică doar opțiunea privită. O alegere cere două cicluri
// închis–deschis pe aceeași opțiune, indiferent cât timp a fost privită.
export class DoubleBlinkInput {
  constructor(tracker, gapMs = 650) {
    this.tracker = tracker;
    this.gapMs = gapMs;
    this.reset();
  }

  get progress() { return this.firstAt === null ? 0 : .5; }
  get ready() { return this.tracker.ready; }

  reset(delay = 0) {
    this.tracker.reset();
    this.wait = delay;
    this.resumeAt = this.last = this.movingSince = null;
    this.closedAt = this.firstAt = null;
    this.candidate = this.held = this.hint = null;
    this.leftOpen = this.rightOpen = 0;
  }

  update(frame) {
    const { t, face, feats } = frame;
    if (!face || !feats || !Number.isFinite(t)) {
      this.reset(this.wait);
      this.hint = face ? 'Aștept ochii deschiși' : 'Nu văd fața';
      return;
    }
    if (this.last !== null && (t <= this.last || t - this.last > 200)) this.reset(this.wait);
    this.last = t;
    this.resumeAt ??= t + this.wait;
    if (t < this.resumeAt) return;
    this.wait = 0;

    const left = eyelid(feats.bsL, feats.earL, this.leftOpen);
    const right = eyelid(feats.bsR, feats.earR, this.rightOpen);
    if (left === 'missing' || right === 'missing') {
      this.reset();
      this.hint = 'Aștept să văd ambii ochi';
      return;
    }
    if (this.closedAt === null && this.firstAt !== null && t - this.firstAt > this.gapMs) {
      this.firstAt = null;
    }
    // Nu citim poziția irișilor pe durata clipirii. Pleoapele pot acoperi
    // irisul sau pot începe mișcarea la câteva cadre distanță.
    if (left !== right || left === 'moving') {
      this.movingSince ??= t;
      if (t - this.movingSince >= 120) {
        this.reset();
        this.hint = 'Aștept ochii deschiși';
      }
      return;
    }
    const started = this.movingSince ?? t;
    this.movingSince = null;
    if (left === 'closed') {
      if (!this.held) {
        this.hint = 'Aștept ochii deschiși';
        return;
      }
      if (this.closedAt === null && this.firstAt !== null && t - this.firstAt < 70) return this.reset();
      // O clipire rapidă poate avea doar un cadru complet închis.
      // Includem coborârea pleoapelor numai după închiderea ambilor ochi.
      this.closedAt ??= started;
      if (t - this.closedAt > 450) this.reset();
      return;
    }

    if (this.closedAt !== null) {
      const ms = t - this.closedAt;
      this.closedAt = null;
      if (ms < 40 || ms > 450) return this.reset();
      if (this.firstAt !== null) {
        const id = this.held;
        this.reset(200);
        return id;
      }
      this.firstAt = t;
      return;
    }
    // Dăm irisului timp să redevină vizibil după prima clipire.
    if (this.firstAt !== null && t - this.firstAt < 70) return;
    this.leftOpen = adaptOpen(this.leftOpen, feats.earL);
    this.rightOpen = adaptOpen(this.rightOpen, feats.earR);
    const id = this.tracker.track(frame) || null;
    this.hint = this.tracker.hint;
    if (id !== this.candidate) {
      this.firstAt = this.held = null;
      this.candidate = id;
      this.since = t;
    }
    if (id && t - this.since >= 90) this.held = id;
  }
}
