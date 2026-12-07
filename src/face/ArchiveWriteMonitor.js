// Report committed writes, not merely a selected exhibition date.
export class ArchiveWriteMonitor {
  constructor(onChange = () => {}) {
    this.pending = new Set(); this.errors = new Map(); this.lastSavedAt = null;
    this.onChange = onChange;
  }
  read() {
    return { pending: this.pending.size, lastSavedAt: this.lastSavedAt,
      lastError: [...this.errors.values()].at(-1) ?? null };
  }
  async run(kind, operation, shouldRecord = () => true) {
    const task = Promise.resolve().then(operation);
    this.pending.add(task); this.onChange();
    try {
      const result = await task;
      if (shouldRecord()) { this.lastSavedAt = Date.now(); this.errors.delete(kind); }
      return result;
    } catch (error) {
      this.errors.set(kind, error.message); throw error;
    } finally { this.pending.delete(task); this.onChange(); }
  }
  async flush() {
    // Include writes queued while an earlier transaction was completing.
    while (this.pending.size) await Promise.all([...this.pending]);
    if (this.errors.size) throw new Error([...this.errors.values()].at(-1));
  }
}
