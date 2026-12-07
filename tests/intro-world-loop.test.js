import test from 'node:test';
import assert from 'node:assert/strict';
import { INTRO_WORLDS, shuffledWorlds, sampleIntroShot } from '../src/intro/WorldLoopShots.js';

test('intro shuffle covers all five worlds and never repeats at a loop boundary', () => {
  for (const previous of INTRO_WORLDS) {
    for (const random of [() => 0, () => .5, () => .999]) {
      const order = shuffledWorlds(previous, random);
      assert.deepEqual([...order].sort(), [...INTRO_WORLDS].sort());
      assert.notEqual(order[0], previous);
    }
  }
});

test('intro camera paths remain finite, above ground, and continuous', () => {
  for (let style = 0; style < 4; style++) {
    let previous = sampleIntroShot(style, 0);
    for (let step = 1; step <= 1000; step++) {
      const pose = sampleIntroShot(style, step / 1000);
      for (const value of Object.values(pose)) assert.ok(Number.isFinite(value));
      assert.ok(pose.y > 0);
      assert.ok(pose.fov >= 30 && pose.fov <= 65);
      for (const key of ['x', 'y', 'z', 'roll']) assert.ok(Math.abs(pose[key] - previous[key]) < .01);
      previous = pose;
    }
  }
});
