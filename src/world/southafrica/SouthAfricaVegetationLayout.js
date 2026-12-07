// Shared dry scrub islands: irregular spacing leaves open soil between colonies.
export const DRY_SCRUB_PATCHES = [
  [-83, 47, 22, 17], [83, 50, 22, 20],
  [-82, -80, 18, 28], [84, -118, 23, 25],
  [-28, 64, 22, 17], [56, 81, 16, 25],
  [-70, 12, 12, 20], [-64, -151, 18, 14],
  [-44, 39, 13, 12], [-13, 45, 11, 10], [29, 48, 14, 12],
  [-59, 91, 17, 22], [5, 105, 16, 21], [66, 148, 17, 28],
  ...[-119, 119, -225, 225].flatMap((x, row) =>
    [-175, -92, -10, 73, 164].map((z, i) => [x + (i % 2 * 6 - 3), z + row * 3, 14, 24])),
  ...[-300, -180, -60, 65, 185, 305].flatMap(x =>
    [-278, 279].map(z => [x, z, 36, 22])),
];

let seed = 74119;
const random = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};

// Reuse the supplied acacia, small tree, tall tree, shrub and aloe assets.
export const EXTRA_DRY_PLANTS = Array.from({ length: 5 }, () => []);
DRY_SCRUB_PATCHES.forEach(([x, z, rx, rz], patch) => {
  for (let i = 0; i < 12; i++) {
    const angle = random() * Math.PI * 2;
    const radius = Math.sqrt(random());
    const kind = 3 + i % 2;
    EXTRA_DRY_PLANTS[kind].push({
      x: x + Math.cos(angle) * radius * rx,
      z: z + Math.sin(angle) * radius * rz,
      scale: kind === 0 ? 14 + random() * 7
        : kind < 3 ? 10 + random() * 5 : 4 + random() * 4,
      rotation: random() * Math.PI * 2,
    });
  }
});

// Deliberate canopy structure: open forecourt, entry avenue, parking edge,
// then small peripheral groves. Shrubs retain the irregular dry-soil patches.
export const PLANNED_TREES = [
  [[-77, 55], [-86, 62], [-80, 74], [77, 57], [86, 65],
    [-80, -154], [-91, -161], [80, -153]].map(([x, z], i) =>
    ({ x, z, scale: 16 + i % 3, rotation: i * 1.37 })),
  [[-61, 8], [-61, 24], [-61, 40], [41, 70], [46, 98],
    [50, 126], [53, 154], [53, 182]].map(([x, z], i) =>
    ({ x, z, scale: 11 + (i % 3) * .45, rotation: i * 2.1 })),
  [[-78, -62], [-78, -89], [-78, -116], [78, -62], [78, -89], [78, -116]]
    .map(([x, z], i) => ({ x, z, scale: 11 + (i % 2) * .6, rotation: i * 1.7 })),
];
