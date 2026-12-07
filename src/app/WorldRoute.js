export const WORLD_IDS = Object.freeze(['nevada', 'hamina', 'lightcable', 'kobe', 'southafrica']);
export const MAIN_WORLD_IDS = Object.freeze(['nevada', 'hamina', 'southafrica']);
export const INTERLUDE_WORLD_IDS = Object.freeze(['lightcable', 'kobe']);

function shuffled(items, random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function createRandomWorldRoute(random = Math.random) {
  const worlds = shuffled(MAIN_WORLD_IDS.filter(id => id !== 'southafrica'), random);
  const interludes = shuffled(INTERLUDE_WORLD_IDS, random);
  return [worlds[0], interludes[0], worlds[1], interludes[1], 'southafrica'];
}

export function createWorldRoute(search = '', random = Math.random, allowOverride = false) {
  const requestedOrder = new URLSearchParams(search).get('worldOrder');
  const requested = requestedOrder?.split(',');
  if (allowOverride && requested?.length === WORLD_IDS.length
    && new Set(requested).size === WORLD_IDS.length
    && requested.every((id) => WORLD_IDS.includes(id))
    && requested[0] !== 'lightcable') return requested;
  return createRandomWorldRoute(random);
}
