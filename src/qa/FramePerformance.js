// Opt-in local diagnostics. No telemetry, network calls or per-frame DOM writes.
export class FramePerformance {
  constructor(stage, renderer) {
    this.stage = stage;
    this.renderer = renderer;
    this.lastStart = null;
    this.publishedAt = 0;
    this.samples = [];
    this.sections = {};
  }

  begin(now = performance.now()) {
    this.started = now;
    this.marked = now;
    this.interval = this.lastStart === null ? 0 : now - this.lastStart;
    this.lastStart = now;
  }

  mark(name, now = performance.now()) {
    const section = this.sections[name] ??= { total: 0, count: 0, max: 0 };
    const duration = now - this.marked;
    section.total += duration;
    section.count += 1;
    section.max = Math.max(section.max, duration);
    this.marked = now;
  }

  end(world, now = performance.now()) {
    if (this.interval > 0) {
      this.samples.push({ interval: this.interval, cpu: now - this.started });
    }
    if (now - this.publishedAt < 3000 || this.samples.length < 20) return;
    const intervals = this.samples.map(s => s.interval).sort((a,b)=>a-b);
    const cpu = this.samples.map(s => s.cpu).sort((a,b)=>a-b);
    const percentile = (values,p) => +values[Math.min(values.length-1,Math.floor(values.length*p))].toFixed(2);
    const total = intervals.reduce((a,b)=>a+b,0);
    const result = {
      memoryFrames: this.memoryFrames ?? 0,
      world, frames: intervals.length, fps: +(1000*intervals.length/total).toFixed(1),
      frameP50: percentile(intervals,.5), frameP95: percentile(intervals,.95),
      frameMax: percentile(intervals,1), cpuP50: percentile(cpu,.5), cpuP95: percentile(cpu,.95),
      over50ms: intervals.filter(n=>n>50).length,
      buffer: [this.renderer.domElement.width,this.renderer.domElement.height],
      sections: Object.fromEntries(Object.entries(this.sections).map(([name,s])=>
        [name,{average:+(s.total/s.count).toFixed(2),max:+s.max.toFixed(2)}])),
    };
    this.stage.dataset.performance = JSON.stringify(result);
    this.samples.length=0;
    this.sections={};
    this.publishedAt=now;
  }
}
