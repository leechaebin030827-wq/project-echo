import test from 'node:test';
import assert from 'node:assert/strict';
import { createPhotoFlight, samplePhotoFlight, KOBE_PHOTO_RETURN_TIME } from '../src/world/kobe/KobePhotoGustMotion.js';
import { sampleKobeTunnelPanic } from '../src/world/kobe/KobeWorld.js';

test('gust begins on the return, after the tunnel startle hold', () => {
  assert.equal(sampleKobeTunnelPanic(KOBE_PHOTO_RETURN_TIME - .001, 0, 0, -20).hidden, true);
  assert.equal(sampleKobeTunnelPanic(KOBE_PHOTO_RETURN_TIME + .001, 0, 0, -20).hidden, false);
});

test('three of twelve papers linger; the others pass in staggered gusts', () => {
  const flights = Array.from({ length: 12 }, (_, i) => createPhotoFlight(i, () => .5));
  assert.equal(flights.filter((f) => f.pinned).length, 3);
  assert.ok(flights[8].delay > flights[4].delay && flights[4].delay > flights[0].delay);
  assert.ok(flights.filter((f) => !f.pinned).every((f) => f.hold < .1));
});

test('arrival, attachment and peel are continuous, with finite motion', () => {
  const f = createPhotoFlight(0, () => .5);
  for (const boundary of [f.delay + f.approach, f.delay + f.approach + f.hold]) {
    const a = samplePhotoFlight(f, boundary - 1e-7);
    const b = samplePhotoFlight(f, boundary + 1e-7);
    for (const key of ['x', 'y', 'scale', 'z', 'rx', 'ry', 'rz', 'opacity']) {
      assert.ok(Math.abs(a[key] - b[key]) < .001, key);
    }
  }
  for (let t = 0; t < 8; t += .017) {
    const pose = samplePhotoFlight(f, t);
    if (pose.visible) {
      for (const key of ['x', 'y', 'scale', 'z', 'rx', 'ry', 'rz', 'opacity']) assert.ok(Number.isFinite(pose[key]));
      assert.ok(pose.opacity >= 0 && pose.opacity <= 1);
    }
  }
  assert.equal(samplePhotoFlight(f, 8).visible, false);
});
