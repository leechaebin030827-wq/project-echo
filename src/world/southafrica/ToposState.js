import { toposPhaseDuration } from '../../content/SouthAfricaTopos.js';

// One clock, driven by the existing render loop. No delayed work survives exit.
export class ToposState {
  constructor() { this.completed = new Set(); this.cancel(); }
  open(id) { this.cancel(); this.id = id; this.phase = id === 'flag' ? 'location' : 'ready'; }
  cancel() { this.id = null; this.phase = 'idle'; this.elapsed = 0; this.angle = 0; }
  setPhase(phase) { this.phase = phase; this.elapsed = 0; }
  turn(degrees) {
    return false;
  }
  act() {
    return false;
  }
  update(delta) {
    this.elapsed += Math.max(0, Math.min(delta, .1));
    if (this.id === 'wind' && this.phase === 'ready') {
      const t = Math.min(this.elapsed / toposPhaseDuration('wind', 'ready'), 1);
      this.angle = 135 * t * t * t * (t * (t * 6 - 15) + 10);
    }
    if (this.elapsed < toposPhaseDuration(this.id, this.phase)) return false;
    if (this.phase === 'ready' && this.id === 'wind') this.setPhase('gust');
    else if (this.phase === 'ready' && this.id === 'water') this.setPhase('dry');
    else if (this.phase === 'dry') this.setPhase('loop');
    else if (this.phase === 'portrait') this.setPhase('other');
    else if (this.phase === 'other') this.setPhase('linked');
    else { this.completed.add(this.id); this.setPhase('completed'); }
    return true;
  }
}
