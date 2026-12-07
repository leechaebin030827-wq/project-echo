// Event-only instrumentation: no render-loop hooks, pointer sampling or synchronous storage.
export class VisitorAnalytics {
  constructor({ day, enabled = true, workerFactory = () => new Worker(new URL('./analytics.worker.js', import.meta.url), { type: 'module' }) } = {}) {
    this.day = day; this.pending = new Map(); this.seq = 0; this.ended = false;
    if (!enabled) return;
    try {
      this.worker = workerFactory();
      this.worker.onmessage = ({ data }) => {
        if (data.ack) for (const id of data.ack) this.pending.delete(id);
      };
      this.worker.onerror = () => {}; // Analytics must never interrupt the exhibition.
    } catch { /* Unsupported workers disable logging without blocking the visitor. */ }
    this.onHide = () => { this.end('page_closed'); this.beacon(); };
    globalThis.window?.addEventListener('pagehide', this.onHide);
  }
  start() {
    if (!this.worker || this.session) return;
    this.session = crypto.randomUUID(); this.started = performance.now();
    this.event('session_start');
    this.heartbeat = setInterval(() => this.event('heartbeat'), 15000);
  }
  event(type, target = '') {
    if (!this.worker || !this.session || this.ended) return;
    const event = { id: `${this.session}:${++this.seq}`, session: this.session, seq: this.seq,
      at: Date.now(), elapsed: Math.round(performance.now() - this.started), day: this.day,
      type, world: this.world || '', target: String(target).slice(0, 100) };
    // Bounded shutdown fallback; normal persistence and retries run in the worker.
    if (this.pending.size >= 96) this.pending.delete(this.pending.keys().next().value);
    this.pending.set(event.id, event);
    try { this.worker.postMessage(event); } catch { /* Fail open. */ }
  }
  enterWorld(world) {
    if (world === this.world) return;
    this.world = world; this.event('world_enter');
  }
  end(reason) {
    if (this.ended || !this.session) return;
    this.event('session_end', reason); this.ended = true; clearInterval(this.heartbeat);
  }
  beacon() {
    if (!this.pending.size) return;
    try {
      navigator.sendBeacon('/__echo/analytics/events', new Blob([JSON.stringify([...this.pending.values()])], { type: 'application/json' }));
    } catch { /* Worker keeps committed batches for retry on the next visit. */ }
  }
}
