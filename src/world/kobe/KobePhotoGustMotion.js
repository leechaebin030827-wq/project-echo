const clamp = (x) => Math.max(0, Math.min(1, x));
const smooth = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
export const KOBE_PHOTO_RETURN_TIME = 4.8;

export function createPhotoFlight(index, random = Math.random) {
  const pinned = index % 4 === 0;
  return {
    pinned, delay: Math.floor(index / 4) * .66 + (index % 4) * .07 + random() * .13,
    approach: .78 + random() * .38,
    hold: pinned ? .65 + random() * .75 : .02,
    fall: pinned ? 1.8 + random() * .6 : .8 + random() * .5,
    x: pinned ? [.29, .72, .46][Math.floor(index / 4) % 3] : .05 + random() * .9,
    y: pinned ? [.36, .55, .68][Math.floor(index / 4) % 3] : .18 + random() * .62,
    width: pinned ? .42 + random() * .12 : .21 + random() * .19,
    angle: (random() - .5) * 38, phase: random() * Math.PI * 2,
    drift: (random() < .5 ? -1 : 1) * (.25 + random() * .5),
    spin: (random() - .5) * 160,
  };
}

export function samplePhotoFlight(flight, time, origin = { x: .5, y: .4 }) {
  const age = time - flight.delay;
  const end = flight.approach + flight.hold + flight.fall;
  if (age < 0 || age >= end) return { visible: false, phase: age < 0 ? 'waiting' : 'done' };
  if (age < flight.approach) {
    const p = age / flight.approach;
    const rush = 1 - (1 - p) ** 3;
    const flutter = Math.sin(p * 13 + flight.phase) * Math.sin(Math.PI * p);
    return {
      visible: true, phase: 'approach',
      x: mix(origin.x, flight.x, rush) + flutter * .035,
      y: mix(origin.y, flight.y, rush) - Math.sin(Math.PI * p) * .07,
      scale: mix(.08, 1, rush), z: -700 * (1 - rush),
      rx: flutter * 38, ry: flutter * 52,
      rz: flight.angle + flutter * 24,
      opacity: smooth(p / .1), bend: flutter * 12,
    };
  }
  const attached = age - flight.approach;
  if (attached < flight.hold) {
    const envelope = Math.sin(Math.PI * attached / flight.hold);
    const flutter = Math.sin(attached * 22 + flight.phase) * envelope;
    return {
      visible: true, phase: flight.pinned ? 'attached' : 'passing',
      x: flight.x + flutter * .0025, y: flight.y + envelope * .006,
      scale: 1, z: 0, rx: flutter * 1.8, ry: flutter * 2.4,
      rz: flight.angle + flutter * .8, opacity: 1, bend: flutter * 3,
    };
  }
  const p = clamp((attached - flight.hold) / flight.fall);
  const peel = smooth(p / .36);
  const flutter = Math.sin(p * 18 + flight.phase) * Math.sin(Math.PI * p);
  return {
    visible: true, phase: 'falling',
    x: flight.x + flight.drift * p * p + flutter * .025 * peel,
    y: flight.y - .045 * Math.sin(Math.PI * peel) + 1.25 * p * p,
    scale: 1 - .28 * smooth(p), z: -180 * smooth(p),
    rx: -62 * peel + flutter * 24,
    ry: flight.drift * 58 * peel + flutter * 28,
    rz: flight.angle + flight.spin * p * p,
    opacity: 1 - smooth((p - .72) / .28), bend: 18 * Math.sin(Math.PI * peel) + flutter * 10,
  };
}
