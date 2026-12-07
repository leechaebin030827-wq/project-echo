import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createParkingFleet, PARKING_CAR_CENTRES } from '../src/world/southafrica/SouthAfricaParking.js';
import { CT2_SITE_LAYOUT } from '../src/world/southafrica/SouthAfricaSiteLayout.js';

test('four-car asset stays in the marked bays, clears the aisle and has a bounded rendering cost', async () => {
  const bytes = await readFile(new URL('../public/models/southafrica/parking_cars.local.glb', import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  const fleet = createParkingFleet(gltf.scene); fleet.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(fleet), lot = CT2_SITE_LAYOUT.parking;
  assert.ok(bounds.min.x > lot.x - lot.width / 2 && bounds.max.x < lot.x + lot.width / 2);
  assert.ok(bounds.min.z > 26 && bounds.max.z < lot.z + lot.length / 2, 'parked row clears the central vehicle aisle and rear kerb');
  assert.ok(bounds.min.y >= .074 && bounds.max.y < 2, 'tyres sit on pavement, cars remain life-size');
  assert.equal(PARKING_CAR_CENTRES.length, 4);
  for (let i = 1; i < PARKING_CAR_CENTRES.length; i++) assert.ok(Math.abs(PARKING_CAR_CENTRES[i] - PARKING_CAR_CENTRES[i-1] - 2.6) < 1e-8);
  let draws = 0, triangles = 0;
  fleet.traverse(mesh => { if (mesh.isMesh) { draws++; triangles += mesh.geometry.index.count / 3; } });
  assert.ok(draws <= 12); assert.ok(triangles <= 22000);
  assert.equal(fleet.userData.assetSource, 'local-authored', 'never present a denied Meshy request as generated work');
});
