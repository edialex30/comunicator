// Ține ecranul aprins cât timp aplicația e deschisă (Screen Wake Lock).
// Dacă browserul eliberează blocarea (ex. aplicația a fost în fundal), o cere din nou.

export class WakeLock {
  constructor() {
    this.supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
    this.active = false;
    this.wanted = false;
    this.error = null;
    this.sentinel = null;
    document.addEventListener('visibilitychange', () => {
      if (this.wanted && document.visibilityState === 'visible') this._request();
    });
  }

  async enable() {
    this.wanted = true;
    await this._request();
  }

  disable() {
    this.wanted = false;
    this.sentinel?.release().catch(() => {});
    this.sentinel = null;
    this.active = false;
  }

  async _request() {
    if (!this.wanted || !this.supported || this.pending || this.active || document.visibilityState !== 'visible') return;
    this.pending = true;
    try {
      const s = await navigator.wakeLock.request('screen');
      if (!this.wanted) return await s.release();
      this.sentinel = s;
      this.active = true;
      this.error = null;
      s.addEventListener('release', () => {
        if (this.sentinel !== s) return;
        this.active = false;
        this.sentinel = null;
        if (this.wanted && document.visibilityState === 'visible') setTimeout(() => this._request(), 1000);
      });
    } catch (e) {
      this.active = false;
      this.error = (e && e.message) || String(e);
    } finally {
      this.pending = false;
    }
  }
}
