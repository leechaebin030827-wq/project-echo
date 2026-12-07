import { CAPTIONS } from '../intro/config.js';
import { WORLD_PRESENTATION } from '../content/WorldPresentation.js';
import { WORLD_CAPTIONS, RETURN_LINES } from '../content/WorldUiCopy.js';
import * as narration from '../content/WorldNarration.js';
import { NEVADA_INTERACTIONS } from '../content/NevadaInteractions.js';
import { HAMINA_INTERACTIONS } from '../content/HaminaInteractions.js';
import { KOBE_ARCHIVE_INTERACTIONS } from '../content/KobeInteractions.js';
import { TOPOS_COPY } from '../content/SouthAfricaTopos.js';
import { SOUTH_AFRICA_INTERACTIONS } from '../content/SouthAfricaInteractions.js';

export const WORLDS = [
  ['nevada', 'Nevada / USA'], ['hamina', 'Hamina / Finland'],
  ['lightcable', 'Pacific Ocean'], ['kobe', 'Kobe / Japan'], ['southafrica', 'Cape Town / South Africa'],
];
export function captionCatalog(world = 'nevada', mode = 'caption') {
  const result = [];
  const add = (label, ko, local = '', scope = 'world') => {
    if (typeof ko === 'string') result.push({ id: String(result.length), label, ko, local, scope });
  };
  const pairs = (label, lines, scope = 'world') => lines.forEach(([ko, local], i) => add(`${label} ${i + 1}`, ko, local, scope));
  if (mode === 'intro') {
    for (const [name, lines] of Object.entries(CAPTIONS)) lines.forEach((line, i) => add(`${name} · ${i + 1}`, line.ko, line.en));
    add('촬영 안내', '정면을 바라보고 얼굴이 선명하게 보이도록 맞춰 주세요.', 'Center your face and look straight at the camera.');
    return result;
  }
  const presentation = WORLD_PRESENTATION[world];
  add('기본 자막', presentation.defaultCaption.korean, presentation.defaultCaption.local);
  if (world === 'southafrica') {
    for (const item of Object.values(TOPOS_COPY)) {
      pairs(item.title, [...(item.hover ? [item.hover] : []), ...(item.ready ? [item.ready] : []), ...(item.other ? [item.other] : []), ...['gust', 'dry', 'loop', 'portrait', 'linked', 'location'].flatMap(phase => item[phase] ?? [])]);
    }
  }
  const interactions = { nevada: NEVADA_INTERACTIONS, hamina: HAMINA_INTERACTIONS, kobe: KOBE_ARCHIVE_INTERACTIONS, southafrica: SOUTH_AFRICA_INTERACTIONS }[world];
  for (const [name, item] of Object.entries(interactions ?? {})) {
    if (item.hover) pairs(`${name} · 호버`, [item.hover]);
    (item.phrases ?? []).forEach((phrase, index) => {
      const segments = item.captionSegments?.[index];
      if (segments) pairs(`${name} ${index + 1} · 분할`, segments);
      else add(`${name} ${index + 1}`, ...phrase);
    });
  }
  if (world === 'nevada' || world === 'hamina') {
    const dialogue = world === 'hamina' ? narration.HAMINA_CHARACTER_DIALOGUE : narration.CHARACTER_DIALOGUE;
    dialogue.forEach((lines, i) => pairs(`인물 ${i + 1}`, lines));
    pairs('춤', world === 'hamina' ? narration.HAMINA_DANCE_NARRATION : narration.DANCE_NARRATION);
    pairs('환영 의식', world === 'hamina' ? WORLD_CAPTIONS.ritualRecognitionFinnish : WORLD_CAPTIONS.ritualRecognition);
  }
  for (const line of (world === 'lightcable' ? narration.PACIFIC_ARRIVAL_NARRATION : world === 'kobe' ? [...narration.KOBE_ENTRY_FOLLOWUP, ...narration.KOBE_TUNNEL_NARRATION] : [])) {
    add('진입 나레이션', line.korean, line.local);
  }
  if (world === 'lightcable') {
    add('케이블 비밀 통로', narration.PACIFIC_CABLE_SECRET);
    add('물고기 호버', narration.PACIFIC_FISH_HOVER);
    add('데이터 입자 호버', narration.PACIFIC_PARTICLE_HOVER);
    add('데이터 사진', narration.PACIFIC_PARTICLE_PHOTO);
  }
  pairs('월드 이동', [WORLD_CAPTIONS.nextCoordinate], 'shared');
  pairs('귀환', RETURN_LINES, 'shared');
  return result;
}
// Pick actual world-specific caption cards, keeping shared transition/ending
// copy available in the catalog without making every world preview identical.
export function longestCaption(world) {
  return captionCatalog(world).filter(item => item.scope === 'world').reduce((longest, item) => {
    const length = text => [...text.replace(/\r?\n/g, '')].length;
    return !longest || length(item.ko) > length(longest.ko) ? item : longest;
  }, null);
}

export function worldPreviewUrl(world) {
  const order = [world === 'lightcable' ? 'nevada' : world, ...WORLDS.map(([id]) => id).filter(id => id !== (world === 'lightcable' ? 'nevada' : world))];
  const query = new URLSearchParams({ worldQa: '1', worldOrder: order.join(','), typographyBackground: '1', renderQuality: 'balanced' });
  query.set(world === 'lightcable' ? 'lightCableQa' : 'orbitQa', '1');
  return `/?${query}`;
}
