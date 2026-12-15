// Simulatorul: înlocuiește camera. Spațiul (sau butonul de pe ecran) ținut apăsat = ochi închiși,
// săgeata sus = privit în sus. Generează aceleași valori ca o față reală, cu puțin zgomot,
// ca tot restul aplicației (calibrare, praguri, gesturi) să fie testat exact ca în realitate.

export const SIM_POSES = {
  left: { key: 'nose', base: 0, span: -0.2 }, right: { key: 'nose', base: 0, span: 0.2 },
  up: { key: 'bsUp', base: 0.06, span: 0.5 }, down: { key: 'bsDown', base: 0.06, span: 0.5 },
};

export class Simulator {
  constructor() {
    this.closed = false;
    this.up = false;
    this.down = false;
    this.left = false;
    this.right = false;
    this.changedAt = 0;
    this.from = 0; // nivelul de închidere de la care pornește tranziția
  }

  _level(t) {
    const target = this.closed ? 1 : 0;
    const k = Math.min(1, Math.max(0, (t - this.changedAt) / 60)); // 60 ms ca pleoapa să coboare/urce
    return this.from + (target - this.from) * k;
  }

  setClosed(b) {
    if (this.closed === b) return;
    const now = performance.now();
    this.from = this._level(now);
    this.closed = b;
    this.changedAt = now;
  }

  setUp(b) {
    this.up = !!b;
  }

  release() {
    this.setClosed(false);
    this.setUp(false);
    this.down = this.left = this.right = false;
  }

  features(t) {
    const c = this._level(t);
    const n = s => (Math.random() - 0.5) * 2 * s;
    const bs = 0.05 + c * 0.75 + n(0.015);
    const ear = 0.3 - c * 0.2 + n(0.005);
    const u = this.up && c < 0.2 ? 1 : 0;
    const bsUp = 0.06 + u * 0.5 + n(0.015);
    const down = this.down && c < 0.2 ? 1 : 0;
    const iris = (u - down) * 0.06 + n(0.003);
    return {
      bsL: bs,
      bsR: bs + n(0.01),
      earL: ear,
      earR: ear + n(0.004),
      upL: bsUp,
      upR: bsUp + n(0.01),
      downL: 0.06 + down * 0.5 + n(0.015),
      downR: 0.06 + down * 0.5 + n(0.015),
      nose: (Number(this.right) - Number(this.left)) * 0.2 + n(0.002),
      irisL: iris,
      irisR: iris + n(0.002),
      box: { x: 0.3, y: 0.25, w: 0.4, h: 0.5 },
      eyes: { x0: 0.38, x1: 0.62, y: 0.42 },
    };
  }
}
