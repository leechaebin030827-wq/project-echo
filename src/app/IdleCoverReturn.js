export class IdleCoverReturn {
  constructor({ target = window, now = () => performance.now(), idleMs = 70000,
    isAtCover = () => false, canReturn = () => true, onIdle, onError = () => {} }) {
    Object.assign(this, { target, now, idleMs, isAtCover, canReturn, onIdle, onError });
    this.lastActivity = now(); this.retryAt = 0; this.pending = false; this.disposed = false;
    this.position = null;
    this.onActivity = event => {
      if (event.type === 'pointermove') {
        const position = `${event.clientX},${event.clientY}`;
        if (position === this.position) return;
        this.position = position;
      }
      this.lastActivity = this.now();
    };
    this.events = ['pointermove', 'pointerdown', 'wheel', 'keydown'];
    for (const type of this.events) target.addEventListener(type, this.onActivity, { passive: true, capture: true });
    this.timer = setInterval(() => void this.check(), 250);
    this.timer.unref?.();
  }

  isIdle() { return !this.disposed && this.now() - this.lastActivity >= this.idleMs && !this.isAtCover(); }

  async check() {
    if (this.disposed || this.pending) return;
    if (this.isAtCover()) { this.lastActivity = this.now(); return; }
    if (!this.isIdle() || this.now() < this.retryAt || !this.canReturn()) return;
    this.pending = true;
    try {
      // Saving can take time. Input during that save cancels the navigation.
      await this.onIdle(() => this.isIdle() && this.canReturn());
      this.lastActivity = this.now();
    } catch (error) {
      this.retryAt = this.now() + 5000;
      this.onError(error);
    } finally { this.pending = false; }
  }

  dispose() {
    this.disposed = true; clearInterval(this.timer);
    for (const type of this.events) this.target.removeEventListener(type, this.onActivity, true);
  }
}
