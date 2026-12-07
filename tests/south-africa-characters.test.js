import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CharacterManager } from '../src/characters/CharacterManager.js';
import { BaseCharacterAsset } from '../src/characters/BaseCharacterAsset.js';
import { SOUTH_AFRICA_NPC_IDS } from '../src/config.js';
import { coverageDistances } from '../src/face/FaceCoverage.js';
import { joinFaceBoundaryNormals } from '../src/characters/HeadSurfaceSmoothing.js';
import { includeProductionAsset } from '../vite.config.js';

test('South Africa preloads ten unique bases and does not reuse Nevada bases', async () => {
  const original = BaseCharacterAsset.load;
  const calls = [];
  BaseCharacterAsset.load = async (id) => { calls.push(id); return { base: id }; };
  try {
    const manager = {};
    const bases = await CharacterManager.prototype.preload.call(manager, 'southafrica');
    assert.deepEqual(bases.map((base) => base.base), SOUTH_AFRICA_NPC_IDS);
    assert.equal(new Set(calls).size, 10);
    assert.equal(manager.nevadaBases, undefined);
    await CharacterManager.prototype.preload.call(manager, 'southafrica');
    assert.equal(calls.length, 10);
    await CharacterManager.prototype.preload.call(manager, 'hamina');
    assert.equal(calls.length, 20);
    assert.equal(manager.nevadaBases[0].base, 'N01');
  } finally { BaseCharacterAsset.load = original; }
});

test('face coverage fades at inset boundaries and holes, preserving the interior', () => {
  const alpha = new Uint8Array(81).fill(255);
  alpha[4 * 9 + 4] = 0;
  const d = coverageDistances(alpha, 9, 9);
  assert.equal(d[40], 0);
  assert.equal(d[41], 1);
  assert.ok(Math.abs(d[50] - Math.SQRT2) < 1e-6);
  assert.equal(d[0], 1);
  assert.ok(d[20] > 2);
});

test('face/body boundary normals match without moving UVs or vertices', () => {
  const mesh = (normal) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([...normal, ...normal], 3));
    return new THREE.Mesh(g);
  };
  const face = mesh([0, 0, 1]); const body = mesh([0, 1, 1]);
  const before = [...face.geometry.attributes.position.array];
  assert.equal(joinFaceBoundaryNormals(face, [body]), 2);
  assert.deepEqual([...face.geometry.attributes.normal.array], [...body.geometry.attributes.normal.array]);
  assert.deepEqual([...face.geometry.attributes.position.array], before);
});

test('production includes SA runtime models and excludes authoring duplicates', () => {
  assert.equal(includeProductionAsset('models/semantic/character_sa01_runtime.glb'), true);
  assert.equal(includeProductionAsset('models/semantic/character_sa01_face_ready.glb'), false);
});
