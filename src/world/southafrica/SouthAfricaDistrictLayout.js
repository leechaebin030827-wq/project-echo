import * as THREE from 'three';
import { CT2_SITE_LAYOUT, CT2_DISTRICT_LAMPS } from './SouthAfricaSiteLayout.js';

// CT2 is one data center inside a larger, low-rise industrial district.
// Every position below belongs to a road, parcel, utility verge, or horizon row.
export const ROAD_RUNS = [
  { x: 0, z: 224, width: 790, length: 10 },
  { x: 0, z: -222, width: 790, length: 9 },
  ...[-205, -96, 96, 205].map((x) => ({ x, z: 1, width: 8, length: 446 })),
  { x: 39, z: 214.5, width: 6.8, length: 9 },
];

export const PARCELS = [
  // Small frontage facilities fill the visitor's outward view without
  // crossing the existing winding entrance road at x≈20–45.
  { x: -43, z: 121, width: 42, length: 31, height: 5.3 },
  { x: -42, z: 182, width: 50, length: 39, height: 6.1 },
  ...[-151, 151].flatMap((x) => [-159, -65, 67, 157].map((z, index) => ({
    x, z, width: index % 2 ? 47 : 54, length: index % 3 ? 45 : 53,
    height: 6.3 + ((index + (x > 0 ? 2 : 0)) % 3) * 1.35,
  }))),
  ...[-277, 277].flatMap((x) => [-153, -33, 105].map((z, index) => ({
    x, z, width: 70, length: 63, height: 5.5 + index * 1.3,
  }))),
];


// Access is placed in the loading apron, beyond the building's front wall.
export const DRIVEWAYS = [
  ...PARCELS.slice(2).map((p, index) => {
    const roadX = Math.sign(p.x) * (Math.abs(p.x) > 220 ? 205 : 96);
    const edgeX = p.x - Math.sign(p.x) * (p.width / 2 + 4);
    return { x: (roadX + edgeX) / 2, z: p.z + p.length / 2 + 4.3,
      width: Math.abs(edgeX - roadX), length: 7, roadX, parcelIndex: index + 2 };
  }),
  { x: 12, z: 145, width: 54, length: 7 },
  { x: -14, z: 151, width: 6, length: 82 },
];

export function contains(rect, x, z, margin = 0) {
  return Math.abs(x - rect.x) < rect.width / 2 + margin
    && Math.abs(z - rect.z) < rect.length / 2 + margin;
}

// Rectangle subtraction gives junctions one asphalt surface and opens actual
// gaps in kerbs/footways, rather than hiding barriers under another slab.
export function subtractRect(a, b) {
  const l = a.x - a.width / 2, r = a.x + a.width / 2;
  const t = a.z - a.length / 2, d = a.z + a.length / 2;
  const il = Math.max(l, b.x - b.width / 2), ir = Math.min(r, b.x + b.width / 2);
  const it = Math.max(t, b.z - b.length / 2), id = Math.min(d, b.z + b.length / 2);
  if (il >= ir || it >= id) return [a];
  return [[l, t, il, d], [ir, t, r, d], [il, t, ir, it], [il, id, ir, d]]
    .filter(([x1, z1, x2, z2]) => x2 - x1 > .001 && z2 - z1 > .001)
    .map(([x1, z1, x2, z2]) => ({ x: (x1 + x2) / 2, z: (z1 + z2) / 2,
      width: x2 - x1, length: z2 - z1 }));
}
const cut = (rects, obstacles) => obstacles.reduce(
  (pieces, obstacle) => pieces.flatMap(p => subtractRect(p, obstacle)), rects);
export function districtPavements() {
  const all = [...ROAD_RUNS, ...DRIVEWAYS];
  return all.flatMap((r, i) => cut([r], all.slice(0, i)));
}
export function districtEdges(offset, width) {
  // The short campus connector blends directly into the curved entry road.
  return ROAD_RUNS.slice(0, -1).flatMap((r, index) => {
    const horizontal = r.width > r.length;
    const bands = [-1, 1].map(side => horizontal
      ? { x: r.x, z: r.z + side * (r.length / 2 + offset + width / 2), width: r.width, length: width }
      : { x: r.x + side * (r.width / 2 + offset + width / 2), z: r.z, width, length: r.length });
    const openings = [...ROAD_RUNS.filter((_, i) => i !== index), ...DRIVEWAYS]
      .map(o => ({ ...o, width: o.width + 1, length: o.length + 1 }));
    return cut(bands, openings);
  });
}

// Fixture poles occupy a furnishing strip outside the 1.8 m clear footway.
export const DISTRICT_LAMPS = CT2_DISTRICT_LAMPS.map(p => ({
  ...p, x: p.x + Math.sign(p.x) * 1.2,
})).filter(p => !DRIVEWAYS.some(d => contains(d, p.x, p.z, 2.5)));

const curve = (points, closed = false) => new THREE.CatmullRomCurve3(
  points.map(([x, z]) => new THREE.Vector3(x, 0, z)), closed, 'centripetal');
export const entranceCurve = curve(CT2_SITE_LAYOUT.entrance.points);
// Continuous pedestrian route on the east verge, separated from lamp poles.
const footpathPoints = Array.from({ length: 40 }, (_, i) => {
  const t = i / 39 * .88;
  const p = entranceCurve.getPointAt(t), tangent = entranceCurve.getTangentAt(t);
  return [p.x - tangent.z * 9.4, p.z + tangent.x * 9.4];
});
footpathPoints.push([26, 24], [26, 12], [26, -8]);
export const entranceFootpath = curve(footpathPoints);
const s = CT2_SITE_LAYOUT.service;
const serviceCurve = curve([
  [-s.halfX + s.cornerRadius, s.frontZ], [s.halfX - s.cornerRadius, s.frontZ],
  [s.halfX, s.frontZ - s.cornerRadius], [s.halfX, s.rearZ + s.cornerRadius],
  [s.halfX - s.cornerRadius, s.rearZ], [-s.halfX + s.cornerRadius, s.rearZ],
  [-s.halfX, s.rearZ + s.cornerRadius], [-s.halfX, s.frontZ - s.cornerRadius],
], true);
const routes = [
  [entranceFootpath, 1.1],
  [entranceCurve, CT2_SITE_LAYOUT.entrance.width / 2 + .6],
  [serviceCurve, s.width / 2 + .6],
  [curve(CT2_SITE_LAYOUT.parkingEntry.points), CT2_SITE_LAYOUT.parkingEntry.width / 2 + .6],
  [curve(Array.from({ length: 32 }, (_, i) => [Math.cos(i / 32 * Math.PI * 2) * 16.5,
    Math.sin(i / 32 * Math.PI * 2) * 12]), true), 3.1],
].map(([c, halfWidth]) => ({ points: c.getSpacedPoints(240), halfWidth }));
const hardscape = [
  ...ROAD_RUNS.map(r => ({ ...r, width: r.width + (r.width < r.length ? 4.6 : 0),
    length: r.length + (r.width > r.length ? 4.6 : 0) })), ...DRIVEWAYS,
  ...PARCELS.map(p => ({ ...p, width: p.width + 16, length: p.length + 17 })),
  CT2_SITE_LAYOUT.parking, CT2_SITE_LAYOUT.servicePad,
  { x: 48.4, z: 214.25, width: 1.8, length: 8.5 },
  { x: 0, z: -17, width: 100, length: 18 },
  { x: 0, z: -152, width: 76, length: 11 },
  { x: 0, z: -17, width: 7, length: 16 },
  { x: -24, z: 5, width: 2.2, length: 35 },
];
export function canPlant(x, z, radius = 0) {
  const insideBed = [-33, 33].some(cx => Math.abs(x - cx) + radius < 6
    && Math.abs(z + 9.7) + radius < 1.6);
  if (hardscape.some(r => !(insideBed && r.x === 0 && r.z === -17 && r.width === 100)
    && contains(r, x, z, radius + .25))) return false;
  if (routes.some(r => r.points.some(p => Math.hypot(x - p.x, z - p.z) < r.halfWidth + radius + .5))) return false;
  if ([...DISTRICT_LAMPS, ...SITE_LAMPS]
    .some(p => Math.hypot(x - p.x, z - p.z) < radius + 1.5)) return false;
  // Keep approach sightlines open at every public-road junction.
  return !ROAD_RUNS.filter(r => r.length > 100 && r.width < r.length).some(r =>
    Math.abs(x - r.x) < 12 + radius && (Math.abs(z - 224) < 14 + radius || Math.abs(z + 222) < 14 + radius));
}

// Equal arc-length samples keep poles aligned through the entry-road bends.
export const SITE_LAMPS = [
  ...[.12, .33, .54, .75].map((t, i) => {
    const p = entranceCurve.getPointAt(t);
    const tangent = entranceCurve.getTangentAt(t);
    const nx = -tangent.z, nz = tangent.x;
    return { x: p.x + nx * 7, z: p.z + nz * 7,
      dx: -nx, dz: -nz, reach: 3.8, light: i % 2 === 0 };
  }),
  ...CT2_SITE_LAYOUT.streetLamps.slice(4).map(p => ({ ...p,
    dx: p.z === -149 ? 0 : (p.x < 0 ? 1 : -1), dz: p.z === -149 ? 1 : 0,
  })),
  ...[-30, 30].map(x => ({ x, z: -6, dx: x < 0 ? 1 : -1, dz: 0, reach: 2.3, light: true })),
  ...[-30, 30].map(x => ({ x, z: 38, dx: x < 0 ? 1 : -1, dz: 0, reach: 2.3, light: true })),
];
export const STREET_TREES = [-205, -96, 96, 205].flatMap((roadX, row) =>
  Array.from({ length: 14 }, (_, i) => ({
    x: roadX + Math.sign(roadX) * (10.5 + (i % 3) * .25),
    z: -190 + i * 28 + (row % 2) * 9,
    scale: 10.5 + (i % 3) * .7, rotation: i * 2.399963 + row,
  })));
