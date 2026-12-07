import test from 'node:test';
import assert from 'node:assert/strict';
import { nativeRenderQuality, worldPixelRatio } from '../src/app/RenderResolution.js';

const base = { maxPixelRatio: 1.75, maxRenderPixels: 3200000 };

test('landscape 4K display renders its portrait stage at native pixels', () => {
  assert.equal(worldPixelRatio({ ...base, width: 1215, height: 2160, devicePixelRatio: 1 }), 1);
  assert.equal(worldPixelRatio({ ...base, width: 810, height: 1440, devicePixelRatio: 1.5 }), 1.5);
});

test('native quality renders a portrait 4K display at full resolution', () => {
  const balanced = worldPixelRatio({ ...base, width: 2160, height: 3840, devicePixelRatio: 1, native4k: false });
  assert.ok(balanced < 1 && balanced > 0.6);
  assert.equal(worldPixelRatio({ ...base, width: 2160, height: 3840, devicePixelRatio: 1, native4k: true }), 1);
  assert.equal(worldPixelRatio({ ...base, width: 810, height: 1440, devicePixelRatio: 1.5, maxPixelRatio: 1.1, native4k: true }), 1.5);
});


test('exhibition defaults to native quality and balanced remains opt-in', () => {
  assert.equal(nativeRenderQuality(), true);
  assert.equal(nativeRenderQuality('?worldQa=1'), true);
  assert.equal(nativeRenderQuality('?renderQuality=native'), true);
  assert.equal(nativeRenderQuality('?renderQuality=balanced'), false);
  assert.equal(worldPixelRatio({ ...base, width: 2160, height: 3840 }), 1);
});

test('native quality fills physical 4K pixels at different display scaling factors', () => {
  for (const dpr of [1, 1.25, 1.5, 2, 3]) {
    const width = 2160 / dpr;
    const height = 3840 / dpr;
    const ratio = worldPixelRatio({ ...base, width, height, devicePixelRatio: dpr, maxPixelRatio: 1.1 });
    assert.ok(Math.abs(width * ratio - 2160) < 0.001);
    assert.ok(Math.abs(height * ratio - 3840) < 0.001);
  }
});

test('8K displays retain a 4K render budget instead of allocating 8K render targets', () => {
  assert.equal(worldPixelRatio({ ...base, width: 4320, height: 7680 }), 0.5);
});

test('intro layers use the same native 4K policy despite lower balanced budgets', () => {
  for (const maxRenderPixels of [2000000, 2073600]) {
    assert.equal(worldPixelRatio({ width: 2160, height: 3840, maxRenderPixels, maxPixelRatio: 1.25 }), 1);
  }
});
