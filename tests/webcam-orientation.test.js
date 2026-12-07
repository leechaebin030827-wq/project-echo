import assert from 'node:assert/strict';
import test from 'node:test';
import { captureOrientedWebcam } from '../src/face/webcamOrientation.js';

test('webcam source is rotated and mirrored once, matching the visitor preview at every corner', () => {
  const previous = globalThis.document;
  const previousStorage = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => JSON.stringify({ zoom: 1, offsetX: 0, offsetY: 0 }) };
  const video = { videoWidth: 640, videoHeight: 480 };
  let translation;
  let angle;
  let scale;
  const context = {
    translate(x, y) { translation = [x, y]; },
    rotate(value) { angle = value; },
    scale(x, y) { scale = [x, y]; },
    drawImage(source, x, y) { assert.equal(source, video); assert.deepEqual([x, y], [0, 0]); },
  };
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  try {
    const canvas = captureOrientedWebcam(video);
    assert.deepEqual([canvas.width, canvas.height], [480, 640]);
    const corners = [[0, 0], [640, 0], [0, 480], [640, 480]].map(([x, y]) => [
      Math.round(scale[0] * (Math.cos(angle) * x - Math.sin(angle) * y) + translation[0]) + 0,
      Math.round(Math.sin(angle) * x + Math.cos(angle) * y + translation[1]),
    ]);
    assert.deepEqual(scale, [-1, 1]);
    assert.deepEqual(corners, [[480, 640], [480, 0], [0, 640], [0, 0]]);
  } finally { globalThis.document = previous; globalThis.localStorage = previousStorage; }
});
