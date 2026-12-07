import { captionDurationSeconds } from './NevadaInteractions.js';
import { SOUTH_AFRICA_AUDIO_META } from './SouthAfricaAudio.js';

export const TOPOS_CUES = {
  flag: { hover: 'KH-SA01', location: ['AF-T01', 'AF-T02', 'AF-T03'] },
  wind: { hover: 'KH-SA02', ready: ['AF-T04'], gust: ['AF-T05', 'AF-T06'] },
  water: { hover: 'KH-SA03', ready: ['AF-T07'], dry: ['AF-T08'], loop: ['AF-T09', 'AF-T10', 'AF-T11'] },
  mirror: { hover: 'KH-SA04', ready: ['AF-T12'], portrait: ['AF-T13'], other: ['AF-T14'], linked: ['AF-T15', 'AF-T16'] },
};

export const TOPOS_COPY = {
  flag: {
    number: '04', title: 'SOUTH AFRICA',
    hover: ['남아공! 남아공!', 'Suid-Afrika! Suid-Afrika!'],
    location: [
      ['남아공 케이프타운에 오신 걸 환영해요!', 'Welkom in Kaapstad, Suid-Afrika!'],
      ['여기에도 커다란 데이터센터가 있죠.', 'Hier is ook ’n groot datasentrum.'],
      ['구름도 땅에 발을 딛고 있네요!', 'Selfs die wolk staan hier met sy voete op die grond!'],
    ],
  },
  wind: {
    number: '01', title: 'CAPE DOCTOR', subtitle: '바람의 방향',
    hover: ['슈우웅 슈우웅 날려요', 'Woesj, woesj, dit waai weg!'],
    ready: ['이 바람은 이름도 있대요!', 'Hierdie wind het glo selfs ’n naam!'],
    gust: [
      ['여름에 부는 ‘케이프 닥터’래요.', 'Die somerwind word die “Kaapse Dokter” genoem.'],
      ['구름도 바람을 타려나요?', 'Sou die wolke ook op die wind ry?'],
    ],
    note: '여름철 Cape Doctor를 재해석한 장치입니다. 현재 월드의 계절·실시간 풍향을 나타내지 않습니다. SE는 장치의 눈금이며 실제 방위 측정값이 아닙니다.',
    sources: [['City of Cape Town · Cape Doctor', 'https://www.capetown.gov.za/family-and-home/safety-in-the-home/natural-disasters-and-your-home/violent-and-gale-force-winds/']],
  },
  water: {
    number: '02', title: 'DAY ZERO', subtitle: '흐르지 않는 물',
    hover: ['이곳에는 이야기가 잠겨있어요', 'Hier lê ’n storie onder die water.'],
    ready: ['밸브를 열어보세요.', 'Maak die klep oop.'],
    dry: [
      ['이 도시는 큰 물 부족을 겪었대요.', 'Hierdie stad het glo ’n ernstige watertekort beleef.'],
    ],
    loop: [
      ['여긴 냉각수를 돌려 쓴대요.', 'Hier word die koelwater glo hergebruik.'],
      ['이 물은 멈추지 않나봐요!', 'Dit lyk asof hierdie water nooit ophou vloei nie!'],
      ['그것들 처럼요!', 'Net soos hulle!'],
    ],
    note: '50 L는 2018년 2월 시행된 개인별 하루 물 사용 제한입니다. 탱크 용량이나 CT2 사용량이 아닙니다. Teraco의 무소비 설명은 냉각 과정에 한정되며 시설 전체의 물 사용이 0이라는 뜻이 아닙니다. 이 장치는 실제 설비의 도면이 아닌 예술적 해석입니다.',
    sources: [
      ['City of Cape Town · 2018 water restriction', 'https://www.capetown.gov.za/media-and-news/50-litres-per-day-will-help-us-to-avoid-day-zero/'],
      ['Teraco · CT2 cooling design, 2025', 'https://www.teraco.co.za/news/teraco-completes-ct2-data-centre-expansion/'],
    ],
  },
  mirror: {
    number: '03', title: '35 KM', subtitle: '같은 얼굴, 다른 장소',
    hover: ['순간 이동을 한다구요?', 'Jy sê ’n mens kan teleporteer?'],
    ready: ['거울에 당신의 흔적을 남겨보세요.', 'Laat ’n spoor van jouself in die spieël.'],
    portrait: [
      ['어? 저쪽에도 당신이 있네요!', 'O? Daar oorkant is jy ook!'],
    ],
    other: ['저쪽 거울도 볼까요?', 'Sal ons ook na die ander spieël kyk?'],
    linked: [
      ['실제 두 시설은 35km쯤 떨어져 있대요.', 'Die twee werklike fasiliteite is glo omtrent vyf-en-dertig kilometer uitmekaar.'],
      ['멀리서도 광섬유로 이어져 있죠.', 'Selfs oor daardie afstand word hulle deur optiese vesel verbind.'],
    ],
    note: '두 거울의 간격과 연결선은 상징적으로 압축한 표현입니다. 실제 지도·광섬유 경로·전송 지연을 재현하지 않습니다. 기존 세션의 얼굴만 기기 안에서 사용하며, 이 장치는 사진을 외부로 전송하거나 추가 저장하지 않습니다. 촬영한 얼굴이 없으면 익명의 실루엣을 보여줍니다.',
    sources: [
      ['Teraco · CT1–CT2 distance and fibre', 'https://www.teraco.co.za/blog/powering-africas-digital-future-from-the-heart-of-teraco/'],
      ['Teraco · separate power grids', 'https://www.teraco.co.za/blog/teracos-connectivity-ecosystem-expands-in-cape-town/'],
    ],
  },
};

// Keep the established Korean reading pace, extending it when the recording is longer.
export const toposPhraseDuration = (id, phase, index) => {
  const phrases = TOPOS_COPY[id]?.[phase];
  const phrase = Array.isArray(phrases?.[0]) ? phrases[index] : phrases;
  const cue = TOPOS_CUES[id]?.[phase]?.[index];
  return Math.max(captionDurationSeconds(phrase?.[0] ?? ''),
    (SOUTH_AFRICA_AUDIO_META[cue]?.durationMs ?? 0) / 1000 + .15);
};

export const toposPhaseDuration = (id, phase) => {
  const phrases = TOPOS_COPY[id]?.[phase];
  return Array.isArray(phrases?.[0])
    ? phrases.reduce((total, _, index) => total + toposPhraseDuration(id, phase, index), 0)
    : phrases && (phase === 'ready' && id !== 'mirror' || phase === 'other')
      ? toposPhraseDuration(id, phase, 0) : Infinity;
};

export const toposPhraseIndexAt = (id, phase, elapsed) => {
  const phrases = TOPOS_COPY[id]?.[phase];
  if (!phrases) return -1;
  if (!Array.isArray(phrases[0])) return 0;
  let end = 0;
  for (let index = 0; index < phrases.length; index++) {
    end += toposPhraseDuration(id, phase, index);
    if (elapsed < end) return index;
  }
  return phrases.length - 1;
};

export const toposPhraseAt = (id, phase, elapsed) => {
  if (id === 'mirror' && phase === 'approach') return TOPOS_COPY.mirror.ready;
  const phrases = TOPOS_COPY[id]?.[phase];
  const index = toposPhraseIndexAt(id, phase, elapsed);
  return index < 0 ? null : Array.isArray(phrases[0]) ? phrases[index] : phrases;
};

export const toposCueAt = (id, phase, elapsed) =>
  id === 'mirror' && phase === 'approach' ? TOPOS_CUES.mirror.ready[0]
    : TOPOS_CUES[id]?.[phase]?.[toposPhraseIndexAt(id, phase, elapsed)] ?? null;
