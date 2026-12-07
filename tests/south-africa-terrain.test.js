import test from 'node:test';
import assert from 'node:assert/strict';
import { southAfricaTerrainHeight as height, createSouthAfricaTerrainGeometry,
  DISTANT_INDUSTRIAL_PARCELS } from '../src/world/southafrica/SouthAfricaTerrain.js';
import { ROAD_RUNS, DRIVEWAYS, PARCELS } from '../src/world/southafrica/SouthAfricaDistrictLayout.js';

test('visitor floor, service yard, roads and warehouse aprons retain their graded level', () => {
  for (let x = -70; x <= 70; x += 7) for (let z = -155; z <= 48; z += 7) {
    assert.ok(Math.abs(height(x, z) + .045) < 1e-10);
  }
  for (const area of [...ROAD_RUNS, ...DRIVEWAYS, ...PARCELS]) {
    for (const u of [-.49, 0, .49]) for (const v of [-.49, 0, .49]) {
      assert.ok(Math.abs(height(area.x + area.width * u, area.z + area.length * v) + .045) < 1e-10);
    }
  }
});

test('near scrub has modest mounds while distant relief is stronger and asymmetric', () => {
  assert.ok(height(-48, 69) > 1 && height(-48, 69) < 3);
  const ring = radius => Array.from({ length: 80 }, (_, i) => height(
    radius * Math.cos(i / 80 * Math.PI * 2), radius * Math.sin(i / 80 * Math.PI * 2)));
  const close = ring(100), distant = ring(950);
  assert.ok(Math.max(...close) - Math.min(...close) < 4);
  assert.ok(Math.max(...distant) - Math.min(...distant) > 70);
  assert.ok(height(-900, -800) > 90, 'far ridges have readable elevation');
  assert.notEqual(height(800, 600), height(-800, -600), 'no repeated circular hill wall');
});

test('graded district transitions join smoothly, and background buildings sit on flat pads', () => {
  for (const [x, z] of [[405, 120], [0, 255], [-405, -150], [300, -255]]) {
    assert.ok(Math.abs(height(x - .001, z) - height(x + .001, z)) < .01);
    assert.ok(Math.abs(height(x, z - .001) - height(x, z + .001)) < .01);
  }
  for (const parcel of DISTANT_INDUSTRIAL_PARCELS) {
    for (const u of [-.5, 0, .5]) for (const v of [-.5, 0, .5]) {
      assert.ok(Math.abs(height(parcel.x + parcel.width * u, parcel.z + parcel.length * v) - parcel.groundY) < 1e-9);
    }
  }
});

test('continuous terrain mesh stays bounded, finite and upward-facing without a tiled horizon', () => {
  const geometry = createSouthAfricaTerrainGeometry();
  assert.ok(geometry.attributes.position.count < 75000, 'keep terrain within a predictable geometry budget');
  assert.equal(geometry.boundingBox.min.x, -2400); assert.equal(geometry.boundingBox.max.x, 2400);
  assert.ok(geometry.boundingBox.max.y > 150);
  for (const name of ['position', 'normal', 'uv', 'color']) {
    for (const number of geometry.getAttribute(name).array) assert.ok(Number.isFinite(number));
  }
  const normals = geometry.getAttribute('normal');
  for (let i = 0; i < normals.count; i++) assert.ok(normals.getY(i) > 0, 'ground faces the sky');
  geometry.dispose();
});
