import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioController } from '../src/intro/AudioController.js';
import { AUDIO_MIX } from '../src/intro/config.js';

test('both narration sections keep speech above their background music', async () => {
  const speech = [], music = [];
  const audio = {
    safePlay: async (name, options) => { speech.push({ name, ...options }); return true; },
    playMusic: async (name, options = {}) => { music.push(options.targetVolume ?? AUDIO_MIX[name]); return true; },
  };
  assert.equal(await AudioController.prototype.startNarration1AndMusic.call(audio), true);
  assert.equal(await AudioController.prototype.startNarration2AndMusic.call(audio), true);
  assert.deepEqual(speech.map(track => track.volume), [1, 1]);
  assert.deepEqual(music, [1 / 3, 0.2]);
  assert.equal(AUDIO_MIX.worldBgm, 1);
});


test('music track completion does not drown out an ongoing second narration', async () => {
  let requested;
  const audio = {
    narration1: { paused: true, ended: true },
    narration2: { paused: false, ended: false },
    playMusic: async (name, options) => { requested = { name, ...options }; return true; },
  };
  await AudioController.prototype.restoreDefaultMusic.call(audio);
  assert.equal(requested.name, 'defaultBgm');
  assert.equal(requested.targetVolume, 0.2);
});
