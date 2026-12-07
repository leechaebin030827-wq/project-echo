export const NARRATION_GAIN = 1.3;

let context;

// HTML media volume stops at 1; amplify speech after the media element instead.
export class NarrationGain {
  constructor(audio) {
    this.audio = audio;
    this.source = null;
    this.gain = null;
  }

  prepare() {
    const Context = globalThis.window?.AudioContext || globalThis.window?.webkitAudioContext;
    if (!Context) return;
    try {
      context ??= new Context();
      if (!this.source) {
        this.gain = context.createGain();
        this.gain.gain.value = NARRATION_GAIN;
        this.source = context.createMediaElementSource(this.audio);
        this.source.connect(this.gain);
        this.gain.connect(context.destination);
      }
      if (context.state === 'suspended') context.resume().catch(() => {});
    } catch (error) {
      console.warn('[Narration audio] speech gain unavailable', error);
    }
  }

  dispose() {
    this.source?.disconnect();
    this.gain?.disconnect();
  }
}
