import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { softenPlantNormals, tuneFoliageMaterial } from '../src/world/southafrica/SouthAfricaFoliage.js';
import { createDryShrubGeometry } from '../src/world/southafrica/SouthAfricaShrubGeometry.js';

test('foliage smooths split UV seams while leaving UVs and positions intact', () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0,0,0, 1,0,0, 0,1,0, 0,0,0, 0,1,0, -1,0,1,
  ], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0,0, 1,0, 0,1, 1,1, 1,0, 0,0], 2));
  geometry.setIndex([0,1,2, 3,4,5]); geometry.computeVertexNormals();
  const uv = geometry.getAttribute('uv'); const positions = geometry.getAttribute('position');
  softenPlantNormals(geometry);
  assert.equal(geometry.getAttribute('uv'), uv);
  assert.equal(geometry.getAttribute('position'), positions);
  const normal = geometry.getAttribute('normal');
  const a = new THREE.Vector3().fromBufferAttribute(normal, 0);
  const b = new THREE.Vector3().fromBufferAttribute(normal, 3);
  assert.ok(a.distanceTo(b) < 1e-6); assert.ok(a.x > .1 && a.z > .5);
});

test('leaf bounce uses scene irradiance with no fixed night emission', () => {
  const material = tuneFoliageMaterial(new THREE.MeshStandardMaterial({ emissive: '#ffffff' }));
  assert.equal(material.emissiveIntensity, 0);
  assert.equal(material.normalScale.x, .12);
  const shader = { fragmentShader: '#include <map_fragment>\n#include <lights_fragment_end>' };
  material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /leafBounce = mix\(irradiance/);
  assert.match(shader.fragmentShader, /reflectedLight.indirectDiffuse/);
});

test('fine shrub geometry stays within its reserved planting footprint', () => {
  const geometry = createDryShrubGeometry();
  const bounds = geometry.boundingBox;
  for (const axis of ['x','y','z']) {
    assert.ok(bounds.min[axis] >= -1 && bounds.max[axis] <= 1);
  }
  for (const name of ['position','normal','color']) {
    assert.ok(Array.from(geometry.getAttribute(name).array).every(Number.isFinite));
  }
  assert.ok(geometry.getAttribute('position').count / 3 < 15800);
});
