import test from 'node:test';
import assert from 'node:assert/strict';
import { NarrationGain } from '../src/audio/NarrationGain.js';

test('speech is amplified 1.3 times without exceeding media volume or creating duplicate sources', () => {
  const previousWindow = globalThis.window;
  const sources = [], gains = [];
  let resumes = 0;
  const destination = {};
  class Context {
    constructor() { this.state = 'suspended'; this.destination = destination; }
    createMediaElementSource(audio) {
      const source = { audio, connect(node) { this.target = node; }, disconnect() { this.target = null; } };
      sources.push(source);
      return source;
    }
    createGain() {
      const gain = { gain: { value: 1 }, connect(node) { this.target = node; }, disconnect() { this.target = null; } };
      gains.push(gain);
      return gain;
    }
    async resume() { resumes += 1; this.state = 'running'; }
  }
  globalThis.window = { AudioContext: Context };
  try {
    const audio = { volume: 1 }, anotherVoice = { volume: 1 };
    const speech = new NarrationGain(audio);
    speech.prepare();
    speech.prepare();
    new NarrationGain(anotherVoice).prepare();
    assert.equal(sources.length, 2);
    assert.equal(resumes, 1);
    assert.equal(sources[0].audio, audio);
    assert.equal(sources[0].target, gains[0]);
    assert.equal(gains[0].target, destination);
    assert.equal(gains[0].gain.value, 1.3);
    assert.equal(gains[1].gain.value, 1.3);
    assert.equal(audio.volume, 1);
    speech.dispose();
    assert.equal(sources[0].target, null);
    assert.equal(gains[0].target, null);
  } finally {
    globalThis.window = previousWindow;
  }
});
