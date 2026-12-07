// Visitor-facing copy used by world controls and scene overlays.
// The opening/capture script remains in intro/config.js.
export const WORLD_ACTIONS = Object.freeze({
  next: '다음 좌표 탐색',
  returnToStart: 'ECHO 종료',
});

export const WORLD_CAPTIONS = Object.freeze({
  nextCoordinate: [
    '클라우드 너머 당신을 감지한\n또 다른 좌표로 이동합니다.',
    'We sensed your presence beyond the cloud.\nMoving to another coordinate.',
  ],
  nextCoordinateError: ['다음 좌표를 불러오지 못했어요.', 'Could not load the next coordinate.'],
  ritualRecognition: Object.freeze([
    ['어머니 같은 분이 오셨기에,', 'Someone like a mother has come,'],
    ['우리는 이렇게 환영합니다.', 'so this is how we welcome you.'],
    ['아버지 같은 분이 오셨기에,', 'Someone like a father has come,'],
    ['우리는 이렇게 환영합니다.', 'so this is how we welcome you.'],
    ['어머니 그리고 아버지!', 'Mother and father!'],
  ]),
  ritualRecognitionFinnish: Object.freeze([
    ['어머니 같은 분이 오셨기에,', 'Äidin kaltainen ihminen on tullut,'],
    ['우리는 이렇게 환영합니다.', 'siksi toivotamme sinut tervetulleeksi näin.'],
    ['아버지 같은 분이 오셨기에,', 'Isän kaltainen ihminen on tullut,'],
    ['우리는 이렇게 환영합니다.', 'siksi toivotamme sinut tervetulleeksi näin.'],
    ['어머니 그리고 아버지!', 'Äiti ja isä!'],
  ]),
  ritualRecognitionAfrikaans: Object.freeze([
    ['어머니 같은 분이 오셨기에,', 'Iemand soos ’n moeder het gekom,'],
    ['우리는 이렇게 환영합니다.', 'daarom verwelkom ons jou só.'],
    ['아버지 같은 분이 오셨기에,', 'Iemand soos ’n vader het gekom,'],
    ['우리는 이렇게 환영합니다.', 'daarom verwelkom ons jou só.'],
    ['어머니 그리고 아버지!', 'Moeder en vader!'],
  ]),
  danceHover: ['그들은 기쁨의 춤을 춥니다.', 'They dance with joy.'],
  characterQuestion: Object.freeze({
    korean: '당신은 누구예요?',
    english: 'Who are you?',
    finnish: 'Kuka sinä olet?',
    afrikaans: 'Wie is jy?',
  }),
});

export const SOUTH_AFRICA_WORLD_CAPTIONS = Object.freeze({
  nextCoordinate: [WORLD_CAPTIONS.nextCoordinate[0],
    'Ons het jou teenwoordigheid anderkant die wolk waargeneem.\nOns beweeg na ’n ander koördinaat.'],
  nextCoordinateError: [WORLD_CAPTIONS.nextCoordinateError[0], 'Die volgende koördinaat kon nie gelaai word nie.'],
  danceHover: [WORLD_CAPTIONS.danceHover[0], 'Hulle dans van vreugde.'],
});

export const worldCaption = (world, key) =>
  (world === 'southafrica' ? SOUTH_AFRICA_WORLD_CAPTIONS[key] : null) ?? WORLD_CAPTIONS[key];

export const ARCHIVE_UI = Object.freeze({
  photoClose: '사진 닫기',
});

export const RETURN_LINES = Object.freeze([
  ['프로젝트 에코는', 'PROJECT ECHO'],
  ['당신이 업로드한 사진의 흔적을 따라', 'followed the trace of the photo you uploaded'],
  ['클라우드 너머로 향했습니다.', 'and traveled beyond the cloud.'],
  ['그 너머의 공간을 보았나요?', 'Did you see the space beyond it?'],
  ['그곳에서 마주한 것은 정말 당신이었나요?', 'Was what you encountered there really you?'],
]);

export const SOUTH_AFRICA_RETURN_LINES = Object.freeze([
  'PROJECT ECHO',
  'het die spoor gevolg van die foto wat jy opgelaai het',
  'en anderkant die wolk gereis.',
  'Het jy die ruimte daar anderkant gesien?',
  'Was dit werklik jý wat jy daar teëgekom het?',
].map((local, index) => Object.freeze([RETURN_LINES[index][0], local])));

export const SOUTH_AFRICA_RETURN_QUOTE = 'Die wolk is van meet af aan so ontwerp dat gebruikers nie\nhoef te weet waar die fisiese bedieners en netwerke\nagter die wolk geleë is nie.';

export const CURSOR_LABELS = Object.freeze({
  echo: 'PROJECT ECHO',
  character: '누구세요?',
  danceGroup: '이러한 의식',
  characterBack: '이전으로',
});

export const RESEARCH_UI = Object.freeze({
  view: '자료 보기',
  returnToWorld: '월드로 돌아가기',
  close: '자료 닫기',
  source: 'VIEW SOURCE ↗',
  index: 'RESEARCH',
  fact: 'FACT',
  simulation: 'SIMULATION',
});
