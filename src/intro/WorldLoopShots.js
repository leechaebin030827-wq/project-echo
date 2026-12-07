export const INTRO_WORLDS = ['nevada', 'hamina', 'lightcable', 'kobe', 'southafrica'];

export function shuffledWorlds(previous, random = Math.random) {
  const order = [...INTRO_WORLDS];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (order[0] === previous) [order[0], order[1]] = [order[1], order[0]];
  return order;
}

// Normalized camera paths: one continuous shot, never a random position per frame.
export function sampleIntroShot(style, progress, phase = 0) {
  const t = Math.max(0, Math.min(1, progress));
  const a = phase + t * .55;
  if (style === 0) return { x: Math.cos(a) * 1.3, y: .12 + t * .22, z: Math.sin(a) * 1.3, roll: -.24 + t * .38, fov: 58 };
  if (style === 1) return { x: Math.cos(a) * .48, y: 1.7 - t * .3, z: Math.sin(a) * .48, roll: .35 + t * .4, fov: 48 };
  if (style === 2) return { x: 1.4 - t * .8, y: .45 + t * .12, z: .85, roll: .2 - t * .32, fov: 36 + t * 10 };
  return { x: Math.cos(a) * (1.8 - t * .5), y: .7 - t * .3, z: Math.sin(a) * (1.8 - t * .5), roll: -.35 + t * .2, fov: 52 };
}
