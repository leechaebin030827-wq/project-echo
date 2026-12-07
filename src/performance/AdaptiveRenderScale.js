// Hysteresis keeps render targets stable: react to sustained slow frames, then
// wait for several healthy seconds before attempting to restore resolution.
export class AdaptiveRenderScale {
  constructor({ enabled = false, onChange = () => {} } = {}) {
    this.enabled = enabled;
    this.onChange = onChange;
    this.scale = 1;
    this.minimum = .65;
    this.reset();
  }

  setPixelBudget(nativePixels) {
    // Small windows already have little GPU work; never render below ~1080p.
    this.minimum = Math.min(1, Math.max(.65, Math.sqrt(2073600 / Math.max(1, nativePixels))));
    if (this.scale < this.minimum) { this.scale = this.minimum; this.reset(); }
  }

  reset() {
    this.lastTime = null;
    this.elapsed = 0;
    this.frames = 0;
    this.slow = 0;
    this.healthySeconds = 0;
  }

  change(scale) {
    this.scale = Math.max(this.minimum, Math.min(1, scale));
    this.reset();
    this.onChange(this.scale);
  }

  sample(now) {
    if (!this.enabled) return;
    const delta = this.lastTime === null ? 0 : now - this.lastTime;
    this.lastTime = now;
    // Ignore tab suspension and one-off loading/decoding stalls.
    if (delta <= 0 || delta > 120) { this.elapsed = this.frames = this.slow = this.healthySeconds = 0; return; }
    this.elapsed += delta;
    this.frames++;
    if (delta > 22) this.slow++;
    if (this.elapsed < 1500 || this.frames < 30) return;
    const average = this.elapsed / this.frames;
    const overloaded = average > 23 && this.slow / this.frames > .3;
    this.healthySeconds = average < 18.5 ? this.healthySeconds + this.elapsed / 1000 : 0;
    this.elapsed = this.frames = this.slow = 0;
    if (overloaded && this.scale > this.minimum + .001) this.change(this.scale - .1);
    else if (this.healthySeconds >= 10 && this.scale < 1) this.change(this.scale + .05);
  }
}

export function adaptiveRenderEnabled(search = '', offline = false) {
  const quality = new URLSearchParams(search).get('renderQuality');
  return quality === 'auto' || (offline && quality !== 'native' && quality !== 'balanced');
}
