import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { includeProductionAsset, relativePublicAsset } from '../vite.config.js';

test('production filter excludes namespaced Windows source paths', () => {
  const publicDir = path.resolve('public');
  const source = path.toNamespacedPath(path.join(publicDir, 'models', 'Hamina1018.optimized.glb'));
  const relative = relativePublicAsset(publicDir, source);
  assert.equal(relative.split(path.sep).join('/'), 'models/Hamina1018.optimized.glb');
  assert.equal(includeProductionAsset(relative), false);
});

test('production filter retains the Hamina runtime model', () => {
  assert.equal(includeProductionAsset(path.join('models', 'Hamina1018.runtime.glb')), true);
});
