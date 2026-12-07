import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ROAD_RUNS, PARCELS, DRIVEWAYS, DISTRICT_LAMPS, SITE_LAMPS,
  districtEdges, districtPavements, contains, canPlant, entranceCurve, entranceFootpath } from '../src/world/southafrica/SouthAfricaDistrictLayout.js';
import { createSouthAfricaSurroundings } from '../src/world/southafrica/SouthAfricaSurroundings.js';
import { createSouthAfricaRoads } from '../src/world/southafrica/SouthAfricaRoads.js';

const overlap = (a, b) => Math.min(a.x + a.width / 2, b.x + b.width / 2)
  - Math.max(a.x - a.width / 2, b.x - b.width / 2) > 1e-6
  && Math.min(a.z + a.length / 2, b.z + b.length / 2)
  - Math.max(a.z - a.length / 2, b.z - b.length / 2) > 1e-6;
const materials = () => Object.fromEntries(['asphalt', 'concrete', 'earth', 'vegetation']
  .map(key => [key, new THREE.MeshStandardMaterial()]));
test('ECHO forecourt uses the lit pavement material without terrain vertex colours', () => {
  const root = new THREE.Group(), surfaces = materials();
  surfaces.earth.vertexColors = true;
  createSouthAfricaRoads(root, surfaces);
  const island = root.getObjectByName('CT2DropOffPavedIsland');
  assert.equal(island.material, surfaces.asphalt);
  assert.equal(island.material.vertexColors, false);
  assert.equal(root.getObjectByName('CT2ParkingPavement').material, island.material);
});
function instanceBoxes(mesh) {
  mesh.geometry.computeBoundingBox();
  return Array.from({ length: mesh.count }, (_, i) => {
    const matrix = new THREE.Matrix4(); mesh.getMatrixAt(i, matrix);
    return mesh.geometry.boundingBox.clone().applyMatrix4(matrix);
  });
}

test('district kerbs and raised footways do not obstruct junctions or driveways', () => {
  for (const band of [...districtEdges(.18, .22), ...districtEdges(.5, 1.8)]) {
    for (const road of [...ROAD_RUNS, ...DRIVEWAYS]) assert.ok(!overlap(band, road));
  }
});

test('asphalt union covers every route without coplanar overlapping patches', () => {
  const pieces = districtPavements();
  pieces.forEach((a, i) => pieces.slice(i + 1).forEach(b => assert.ok(!overlap(a, b))));
  for (const road of [...ROAD_RUNS, ...DRIVEWAYS]) {
    for (const t of [-.49, -.23, .013, .26, .49]) {
      const x = road.x + (road.width > road.length ? t * road.width : .01);
      const z = road.z + (road.width > road.length ? .01 : t * road.length);
      assert.ok(pieces.some(p => contains(p, x, z)), `Missing road at ${x},${z}`);
    }
  }
});

test('each outer warehouse driveway touches the road and loading apron, not the building', () => {
  assert.equal(DRIVEWAYS.filter(d => d.roadX !== undefined).length, PARCELS.length - 2);
  for (const d of DRIVEWAYS.filter(d => d.roadX !== undefined)) {
    const p = PARCELS[d.parcelIndex];
    assert.ok(ROAD_RUNS.some(r => overlap(d, r)));
    assert.ok(overlap(d, { ...p, width: p.width + 16, length: p.length + 17 }));
    assert.ok(!PARCELS.some(p => overlap(d, p)));
  }
});

test('fixture poles clear pavement, pedestrian paths and vehicle entrances', () => {
  for (const p of DISTRICT_LAMPS) {
    assert.ok(![...ROAD_RUNS, ...DRIVEWAYS, ...districtEdges(.5, 1.8)].some(r => contains(r, p.x, p.z, .2)));
  }
  for (const lamp of SITE_LAMPS.slice(0, 4)) {
    const samples = entranceCurve.getSpacedPoints(1000);
    const nearest = samples.reduce((a, b) => Math.hypot(a.x - lamp.x, a.z - lamp.z)
      < Math.hypot(b.x - lamp.x, b.z - lamp.z) ? a : b);
    assert.ok(Math.hypot(lamp.x - nearest.x, lamp.z - nearest.z) > 6.8);
    assert.ok((nearest.x - lamp.x) * lamp.dx + (nearest.z - lamp.z) * lamp.dz > 6.8);
    assert.ok(Math.hypot(lamp.x + lamp.dx * lamp.reach - nearest.x,
      lamp.z + lamp.dz * lamp.reach - nearest.z) < 3.4, 'Lamp head should illuminate the carriageway');
  }
});

test('planting rejects asphalt, aprons, footways, entry curves and lamp clearance', () => {
  for (const p of [...ROAD_RUNS, ...DRIVEWAYS, ...PARCELS, ...DISTRICT_LAMPS, ...SITE_LAMPS]) {
    assert.equal(canPlant(p.x, p.z, 1), false);
  }
  for (const p of entranceCurve.getSpacedPoints(100)) assert.equal(canPlant(p.x, p.z, 1), false);
  assert.equal(canPlant(76, 100, 2), true);
});

test('built district keeps bollards out of traffic and landscape instances off hardscape', () => {
  const root = new THREE.Group(); createSouthAfricaSurroundings(root, materials());
  const bollards = root.getObjectByName('CT2DistrictBollards');
  for (const b of instanceBoxes(bollards)) {
    const center = b.getCenter(new THREE.Vector3()), size = b.getSize(new THREE.Vector3());
    assert.ok(!ROAD_RUNS.some(r => overlap(r, { x: center.x, z: center.z, width: size.x, length: size.z })));
  }
  for (const [name, radius] of [['CT2RoadsideDryGrassClumps', .5], ['CT2RoadsideLowShrubs', 1.8], ['CT2RoadsidePebbles', .7]]) {
    const mesh = root.getObjectByName(name);
    for (let i = 0; i < mesh.count; i++) {
      const m = new THREE.Matrix4(); mesh.getMatrixAt(i, m);
      const p = new THREE.Vector3().setFromMatrixPosition(m);
      assert.ok(canPlant(p.x, p.z, radius), `${name}: ${p.x},${p.z}`);
    }
  }
});

test('parking entrance intersects no raised east kerb, and road geometry stays finite', () => {
  const root = new THREE.Group(); const roads = createSouthAfricaRoads(root, materials());
  const kerbs = root.children.filter(o => o.name === 'CT2ParkingCurb');
  for (const p of roads.parkingEntry.getSpacedPoints(100)) {
    if (Math.abs(p.x + 28) > .2) continue;
    assert.ok(kerbs.every(k => !new THREE.Box3().setFromObject(k).expandByScalar(2.75).containsPoint(new THREE.Vector3(p.x, .105, p.z))));
  }
  root.traverse(o => {
    if (!o.isMesh) return;
    for (const n of o.geometry.attributes.position.array) assert.ok(Number.isFinite(n));
  });
});

test('real GLB vegetation retains a populated streetscape with clear canopy footprints', async t => {
  const { readFile } = await import('node:fs/promises');
  const { createSouthAfricaKit } = await import('../src/world/southafrica/SouthAfricaKit.js');
  async function geometryOnly(name) {
    const bytes = await readFile(new URL(`../public/models/southafrica/${name}`, import.meta.url));
    const jsonLength = bytes.readUInt32LE(12);
    const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString());
    const binary = bytes.subarray(28 + jsonLength);
    const primitive = gltf.meshes[0].primitives[0];
    const geometry = new THREE.BufferGeometry();
    function attribute(index) {
      const a = gltf.accessors[index], v = gltf.bufferViews[a.bufferView];
      const count = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
      const types = { 5126: [4, 'getFloat32', Float32Array], 5125: [4, 'getUint32', Uint32Array],
        5123: [2, 'getUint16', Uint16Array] };
      const [size, getter, ArrayType] = types[a.componentType];
      const view = new DataView(binary.buffer, binary.byteOffset, binary.byteLength);
      const values = new ArrayType(a.count * count);
      for (let i = 0; i < a.count; i++) for (let c = 0; c < count; c++) {
        values[i * count + c] = view[getter]((v.byteOffset ?? 0) + (a.byteOffset ?? 0)
          + i * (v.byteStride ?? size * count) + c * size, true);
      }
      return new THREE.BufferAttribute(values, count);
    }
    for (const [semantic, index] of Object.entries(primitive.attributes)) {
      geometry.setAttribute({ POSITION: 'position', NORMAL: 'normal', TEXCOORD_0: 'uv' }[semantic], attribute(index));
    }
    geometry.setIndex(attribute(primitive.indices));
    const scene = new THREE.Group(); scene.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial()));
    return { scene };
  }
  const root = createSouthAfricaKit(await geometryOnly('plant_5.runtime.glb'), await geometryOnly('security_5.lite.glb'));
  const footprints = [];
  for (const mesh of root.children.filter(m => m.name.startsWith('CT2Plant'))) {
    const bounds = mesh.geometry.boundingBox;
    const center = bounds.getCenter(new THREE.Vector3()), size = bounds.getSize(new THREE.Vector3());
    for (let i = 0; i < mesh.count; i++) {
      const m = new THREE.Matrix4(); mesh.getMatrixAt(i, m);
      const p = center.clone().applyMatrix4(m);
      const scale = new THREE.Vector3().setFromMatrixScale(m);
      const radius = Math.hypot(size.x, size.z) * scale.x / 2;
      assert.ok(canPlant(p.x, p.z, radius - .001));
      assert.ok(footprints.every(q => Math.hypot(p.x - q.x, p.z - q.z) >= radius + q.radius + .49));
      footprints.push({ x: p.x, z: p.z, radius });
    }
    t.diagnostic(`${mesh.name}: ${mesh.count}`);
  }
  assert.ok(footprints.length >= 35, `Only ${footprints.length} plants survived`);
  assert.ok(root.getObjectByName('CT2PlantSmallTree').count >= 16);
});


test('entrance footpath links the public sidewalk to the lobby without crossing the entry carriageway', () => {
  const samples = entranceCurve.getSpacedPoints(500);
  const path = entranceFootpath.getSpacedPoints(500);
  for (const p of path) {
    assert.ok(samples.every(q => Math.hypot(q.x - p.x, q.z - p.z) > 4.3));
    assert.ok(SITE_LAMPS.every(q => Math.hypot(q.x - p.x, q.z - p.z) > 1.2));
    assert.equal(canPlant(p.x, p.z, .1), false);
  }
  assert.ok(path[0].distanceTo(new THREE.Vector3(48.4, 0, 210)) < .01);
  assert.ok(path.at(-1).distanceTo(new THREE.Vector3(26, 0, -8)) < .01);
  assert.equal(canPlant(33, -9.7, .6), true, 'Intentional facade bed accepts small shrubs');
  assert.equal(canPlant(33, -17, .6), false, 'Adjacent paved forecourt remains clear');
});
