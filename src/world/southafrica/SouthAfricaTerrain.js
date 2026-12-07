import * as THREE from 'three';
import { ROAD_RUNS, DRIVEWAYS, PARCELS } from './SouthAfricaDistrictLayout.js';

const smooth = (a, b, value) => THREE.MathUtils.smootherstep(value, a, b);
const hash = (x, z) => {
  let n = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ 9137;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
};
function noise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), u = smooth(0, 1, x - ix), v = smooth(0, 1, z - iz);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(hash(ix, iz), hash(ix + 1, iz), u),
    THREE.MathUtils.lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), u), v);
}
const rectDistance = (x, z, cx, cz, halfX, halfZ) =>
  Math.hypot(Math.max(0, Math.abs(x - cx) - halfX), Math.max(0, Math.abs(z - cz) - halfZ));

// The campus and existing road/parcel network are graded ground. Natural relief
// starts outside them, without changing the visitor routes or installation floors.
const protectedAreas = [
  { x: 0, z: -54, width: 152, length: 216 },
  ...ROAD_RUNS.map(r => ({ ...r, width: r.width + 14, length: r.length + 14 })),
  ...DRIVEWAYS.map(r => ({ ...r, width: r.width + 8, length: r.length + 8 })),
  ...PARCELS.map(r => ({ ...r, width: r.width + 20, length: r.length + 22 })),
];
const localMounds = [
  [-48, 69, 23, 19, 2.2], [-76, 64, 17, 23, 1.8],
  [75, 84, 16, 38, 2.6], [-83, -172, 25, 19, 2.8], [81, -174, 24, 20, 2.3],
  [-233, 15, 20, 36, 1.7], [235, 28, 19, 39, 2.1],
];

function naturalHeight(x, z) {
  const distance = rectDistance(x, z, 0, 0, 405, 255);
  let local = 0;
  for (const [cx, cz, rx, rz, height] of localMounds) {
    const radius = Math.hypot((x - cx) / rx, (z - cz) / rz);
    if (radius < 1) local += height * (1 - smooth(0, 1, radius));
  }
  if (local > 0) {
    let clearance = Infinity;
    for (const area of protectedAreas) clearance = Math.min(clearance,
      rectDistance(x, z, area.x, area.z, area.width / 2, area.length / 2));
    local *= smooth(0, 9, clearance);
  }
  if (!distance) return -.045 + local;
  const hills = 5 + 22 * noise(x / 230 + 17, z / 230 - 9)
    + 9 * noise(x / 94 - 31, z / 94 + 13) + 3 * noise(x / 33, z / 33);
  // Uneven, elongated ridges with saddles rather than a circular wall of hills.
  const northSpine = z + 820 + 100 * (noise(x / 370, 12) - .5);
  const westSpine = x + 1000 + 150 * (noise(z / 440, 26) - .5);
  const eastSpine = x - 1150 + z * .2 + 110 * (noise(z / 280, 41) - .5);
  const ridge = Math.exp(-(Math.abs(northSpine / 185) ** 1.35)) * (82 + 105 * noise(x / 340 + 1, 8))
    + Math.exp(-((westSpine / 270) ** 2)) * (48 + 83 * noise(z / 310, 19))
    + Math.exp(-((eastSpine / 310) ** 2)) * (32 + 72 * noise(z / 380, 27));
  const erosion = 13 * (noise(x / 57 + 3, z / 57) - .5) + 4 * (noise(x / 23, z / 23 + 8) - .5);
  const brokenRidge = ridge * (.54 + .12 * noise(x / 72 + 4, z / 72));
  return -.045 + local + smooth(0, 185, distance) * (hills + brokenRidge + erosion);
}

// Shared by terrain and background buildings, so a new hillside cannot swallow
// their walls or leave distant roofs floating above their foundations.
export const DISTANT_INDUSTRIAL_PARCELS = [];
for (const z of [-365, 345]) for (let x = -650; x <= 650; x += 105) {
  if (Math.abs(x) < 40 && z > 0) continue;
  const offset = ((Math.round(x / 105) * 7 + (z > 0 ? 3 : 0)) % 5) * 4;
  const px = x + offset;
  DISTANT_INDUSTRIAL_PARCELS.push({ x: px, z, width: 62 + (Math.abs(x) % 3) * 8,
    length: 28 + (Math.abs(x) % 4) * 4, height: 5 + (Math.abs(x) % 5) * .8,
    groundY: naturalHeight(px, z) });
}

export function southAfricaTerrainHeight(x, z) {
  let height = naturalHeight(x, z), weight = 1;
  for (const parcel of DISTANT_INDUSTRIAL_PARCELS) {
    const distance = rectDistance(x, z, parcel.x, parcel.z, parcel.width / 2 + 1, parcel.length / 2 + 1);
    if (distance === 0) return parcel.groundY;
    if (distance < 35) {
      const influence = (1 - smooth(0, 35, distance)) ** 3 * (20 / distance) ** 4;
      height += parcel.groundY * influence; weight += influence;
    }
  }
  return height / weight;
}

export function createSouthAfricaTerrainGeometry() {
  // Concentrate vertices around the developed site; the distant skyline uses a
  // coarser grid. One continuous mesh avoids cracks, tile seams and LOD popping.
  const coordinates = new Set([-405, -255, 255, 405]);
  for (let x = -250; x <= 250; x += 6.25) coordinates.add(x);
  for (let x = -450; x <= 450; x += 12.5) coordinates.add(x);
  for (const sign of [-1, 1]) {
    for (let x = 470; x < 1100; x += 20) coordinates.add(sign * x);
    for (let x = 1100; x <= 2400; x += 65) coordinates.add(sign * x);
  }
  const xCoordinates = new Set(coordinates), zCoordinates = new Set(coordinates);
  for (const parcel of DISTANT_INDUSTRIAL_PARCELS) {
    for (const side of [-1, 1]) {
      xCoordinates.add(parcel.x + side * (parcel.width / 2 + 1));
      zCoordinates.add(parcel.z + side * (parcel.length / 2 + 1));
    }
  }
  const xs = [...xCoordinates].sort((a, b) => a - b), zs = [...zCoordinates].sort((a, b) => a - b);
  const count = xs.length;
  const positions = [], uvs = [], colors = [], indices = [];
  for (const z of zs) for (const x of xs) {
    const height = southAfricaTerrainHeight(x, z);
    positions.push(x, height, z); uvs.push(x / 4800 + .5, z / 4800 + .5);
    const outer = smooth(15, 240, rectDistance(x, z, 0, 0, 405, 255));
    const scrub = noise(x / 140 + 7, z / 140 - 3);
    const stone = smooth(55, 180, height);
    // Restrained scrub/stone variation follows the landform, never a tiled decal.
    colors.push(1 - outer * (.05 + scrub * .14),
      1 - outer * (.015 + scrub * .06),
      1 + outer * (.10 * stone - .09 * scrub));
  }
  for (let z = 0; z < zs.length - 1; z++) for (let x = 0; x < count - 1; x++) {
    const a = z * count + x, b = a + 1, c = a + count, d = c + 1;
    indices.push(a, c, b, b, c, d);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); geometry.setIndex(indices);
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals(); geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  return geometry;
}
