import { saveToolSettings } from '../exhibitionSettings.js';
import '../style.css';
import '../intro/intro.css';
import './typography.css';
import './tool.css';
import '../visual/filters.css';
import { installProjectFilters, mountProjectFilters } from '../visual/filters.js';
import { installDifferenceText } from '../visual/differenceText.js';
import { FIELDS, TYPOGRAPHY_DEFAULTS, STORAGE_KEY, CHANNEL_NAME, normalizeSettings, applySettings, readSavedSettings } from './settings.js';
import { captionCatalog, longestCaption, WORLDS, worldPreviewUrl } from './catalog.js';
import { renderTemplate } from './preview.js';
import { ASSETS } from '../intro/config.js';
import { CrtTextureOverlay } from '../ui/CrtTextureOverlay.js';
import { VintageFilmOverlay } from '../ui/VintageFilmOverlay.js';

const root = document.querySelector('#studio');
root.className = 'studio';
root.innerHTML = `
<header class="studio-header"><div class="brand"><small>PROJECT ECHO</small><h1>Typography Studio</h1></div>
<div class="header-actions"><a class="tool-link" href="/filter-tool.html" target="_blank" rel="noopener">필터 도구</a><span id="status" role="status" aria-live="polite">2160 × 3840 공통 템플릿</span><button id="apply">전시 적용</button><button id="save-project" class="primary">프로젝트 저장</button></div></header>
<main class="studio-layout">
<aside class="panel left">
<section class="section stack"><h2>편집할 템플릿</h2>
<label>화면<select id="mode"><option value="caption">월드 자막</option><option value="intro">인트로 · 촬영 자막</option><option value="entry">월드 진입 빅텍스트</option><option value="cover">인트로 표지 · SVG 빅텍스트</option><option value="quote">인트로 · 엔딩 인용문</option></select></label>
<label>월드<select id="world"></select></label>
<label><input id="live" type="checkbox"> 열린 전시 탭에도 실시간 적용</label><small>아래 수치는 세로 4K 디자인 픽셀 기준입니다. 화면 크기에 따라 비례합니다.</small>
</section>
<section class="section"><h2 id="controls-heading">자막 공통 스타일</h2><div id="controls"></div></section>
<section class="stack"><div class="row"><button id="undo">저장 상태로</button><button id="reset">기본값 복원</button></div><div class="row"><button id="export">JSON 내보내기</button><button id="import">JSON 불러오기</button></div><input id="import-file" type="file" accept="application/json,.json" hidden><small>전시 적용과 저장은 PC에 기록됩니다. 마지막 저장값으로 다음 실행과 오프라인 전시를 엽니다.</small></section>
</aside>
<section class="viewport-area">
<div class="preview-toolbar"><label><input id="guides" type="checkbox"> 안전선</label><select id="resolution" aria-label="검사 기준 해상도"><option value="2160">2160 × 3840 · 4K</option><option value="1080">1080 × 1920</option><option value="4320">4320 × 7680 · 8K</option></select></div>
<div class="preview-wrap"><div id="preview-stage" class="stage"><iframe class="scene-frame" title="실제 월드 배경" tabindex="-1" loading="eager"></iframe><video class="scene-video" muted playsinline loop hidden></video><div class="template-layer"></div><div class="safe-guides" hidden></div></div></div>
<p class="preview-caption" id="preview-description">실제 월드 + 공통 자막 템플릿 · 축소 미리보기</p>
</section>
<aside class="panel right">
<section class="section stack"><h2>실제 문구 미리보기</h2><input id="search" type="search" placeholder="대사 검색" aria-label="대사 검색"><select id="sample" aria-label="자막 선택"></select><div class="row"><button id="previous">이전 문구</button><button id="next">다음 문구</button></div><label>한국어<textarea id="ko"></textarea></label><label>현지어<textarea id="local"></textarea></label><small>문구 입력은 미리보기 전용입니다. 원본 대사는 변경하지 않습니다.</small><label id="video-label" hidden>영상 프레임<input id="video-position" type="range" min="0" max="100" step=".1" value="35"></label><button id="play-video" hidden>영상 재생</button><div class="fit-note" id="fit-note"></div></section>
<section class="section"><h2>다른 월드 비교</h2><small>각 월드 최장 한국어 문장의 줄바꿈 비교 · 배경 제외. 선택하면 실제 월드가 열립니다.</small><div id="gallery" class="gallery"></div></section>
<details class="audit"><summary>공통 템플릿 점검 결과</summary><ul><li>인트로 나레이션, 촬영 안내, 5개 월드 대사, 상호작용, 이동·귀환 자막은 동일 설정을 사용합니다.</li><li>한국어와 현지어의 크기·굵기·자간·행간·간격·위치를 함께 관리합니다.</li><li>진입 지명은 기존 글자 맞춤 방식과 지역별 배치를 유지하면서 공통 크기와 자간을 적용합니다.</li><li>인트로 표지는 SVG 원본을 공유합니다. 글꼴 자간 대신 SVG 조각의 간격을 조정합니다.</li><li>자료 카드, 버튼, 동의 안내는 본문 UI이므로 자막 템플릿에 포함하지 않습니다.</li></ul></details>
</aside></main>`;
const $ = (id) => document.getElementById(id);
const stage = $('preview-stage');
new CrtTextureOverlay(stage);
new VintageFilmOverlay(stage);
installProjectFilters();
mountProjectFilters(stage);
installDifferenceText(stage);
const frame = stage.querySelector('iframe');
const video = stage.querySelector('video');
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL_NAME);
let settings = readSavedSettings();
let saved = { ...settings };
let samples = [];
let filtered = [];
let lastBackground = '';
let frameNumber = 0;
let dirty = false;
const controls = new Map();
const groups = {
  caption: FIELDS.filter(([key]) => key.startsWith('caption')),
  intro: FIELDS.filter(([key]) => key.startsWith('caption')),
  entry: FIELDS.filter(([key]) => key.startsWith('entry')),
  quote: FIELDS.filter(([key]) => key.startsWith('quote')),
  cover: FIELDS.filter(([key]) => key.startsWith('cover')),
};
function status(message) { $('status').textContent = message; }
function send(values) { channel?.postMessage({ type: 'settings', settings: values }); }
function renderControls() {
  controls.clear(); $('controls').replaceChildren();
  for (const [key, label, min, max, step, unit] of groups[$('mode').value]) {
    const item = document.createElement('label'); item.className = 'field';
    item.innerHTML = `<div class="field-heading"><span>${label} <small>${unit}</small></span><input type="number" min="${min}" max="${max}" step="${step}" aria-label="${label} 수치"></div><input type="range" min="${min}" max="${max}" step="${step}" aria-label="${label}">`;
    const [number, range] = item.querySelectorAll('input');
    const change = (input) => {
      if (input.value === '' || !input.validity.valid) return;
      settings = normalizeSettings({ ...settings, [key]: Number(input.value) });
      dirty = JSON.stringify(settings) !== JSON.stringify(saved);
      number.value = range.value = settings[key]; refresh();
      status(dirty ? '수정 중 · 아직 저장하지 않음' : '저장 상태');
    };
    number.addEventListener('input', () => change(number)); range.addEventListener('input', () => change(range));
    number.value = range.value = settings[key]; controls.set(key, [number, range]); $('controls').append(item);
  }
  $('controls-heading').textContent = { caption: '자막 공통 스타일', intro: '자막 공통 스타일', entry: '진입 빅텍스트 공통 스타일', quote: '인용문 공통 스타일', cover: '표지 SVG 스타일' }[$('mode').value];
}
function current() { return { mode: $('mode').value, world: $('world').value, ko: $('ko').value, local: $('local').value }; }
function render() {
  renderTemplate(stage, current());
  if ($('mode').value === 'cover') {
    stage.querySelector('.start-title__camera-array')?.prepend(video);
  }
  for (const card of $('gallery').children) {
    const world = card.dataset.world;
    const sample = longestCaption(world);
    renderTemplate(card.querySelector('.stage'), { mode: $('mode').value === 'entry' ? 'entry' : 'caption', world, ko: sample.ko, local: sample.local });
  }
  const caption = stage.querySelector('.echo-caption,.caption-layer');
  const width = Number($('resolution').value);
  if (caption) {
    const bounds = stage.getBoundingClientRect(); const rect = caption.getBoundingClientRect();
    const spill = rect.bottom > bounds.bottom || rect.left < bounds.left - 1 || rect.right > bounds.right + 1;
    $('fit-note').classList.toggle('warning', spill);
    $('fit-note').textContent = `${width} 기준: 한국어 ${(settings.captionKoSize * width / 2160).toFixed(1)}px · 현지어 ${(settings.captionLocalSize * width / 2160).toFixed(1)}px. ${spill ? '자막이 화면 영역을 벗어납니다.' : '화면 안에 표시됩니다. 긴 문장은 자동 줄바꿈됩니다.'}`;
  } else {
    $('fit-note').classList.remove('warning');
    $('fit-note').textContent = $('mode').value === 'cover' ? 'SVG 원본 글자 모양은 유지합니다. 크기와 간격을 과도하게 늘리면 화면 밖으로 나갈 수 있습니다.' : '4K 디자인을 같은 비율로 축소 표시합니다. 큰 배율에서는 글자가 화면 밖으로 나갈 수 있습니다.';
  }
}
function refresh({ broadcast = true } = {}) {
  applySettings(settings);
  cancelAnimationFrame(frameNumber); frameNumber = requestAnimationFrame(render);
  if (broadcast && $('live').checked) send(settings);
}
function updateBackground() {
  const { mode, world } = current();
  const isVideo = mode === 'intro' || mode === 'cover';
  stage.insertBefore(video, stage.querySelector('.template-layer'));
  frame.hidden = isVideo; video.hidden = !isVideo;
  $('video-label').hidden = $('play-video').hidden = !isVideo;
  if (isVideo) {
    frame.removeAttribute('src'); lastBackground = '';
    const name = mode === 'cover' ? '/intro/assets/opening/opening-background-pingpong.mp4' : $('sample').selectedOptions[0]?.textContent.startsWith('narration2') ? ASSETS.narration2Video : ASSETS.narration1Video;
    if (video.dataset.source !== name) { video.dataset.source = name; video.src = name; video.load(); }
  } else {
    video.pause(); $('play-video').textContent = '영상 재생';
    const url = worldPreviewUrl(world);
    if (url !== lastBackground) { frame.src = url; lastBackground = url; }
  }
  $('preview-description').textContent = isVideo ? '원본 영상 + 공통 템플릿 · 무음 프레임 미리보기' : '실제 월드 + 공통 템플릿 · 배경은 성능 비교용 balanced 렌더링';
}
function chooseSample() {
  const sample = filtered.find(item => item.id === $('sample').value);
  if (sample) { $('ko').value = sample.ko; $('local').value = sample.local; }
  updateBackground(); refresh({ broadcast: false });
}
function filterSamples(preferredId) {
  const query = $('search').value.trim().toLowerCase();
  filtered = samples.filter(item => `${item.label} ${item.ko} ${item.local}`.toLowerCase().includes(query));
  $('sample').replaceChildren(...filtered.map(item => new Option(`${item.label} · ${item.ko}`, item.id)));
  if (preferredId !== undefined && filtered.some(item => item.id === preferredId)) $('sample').value = preferredId;
  $('previous').disabled = $('next').disabled = !filtered.length;
  if (filtered.length) chooseSample();
}
function loadSamples() {
  samples = captionCatalog($('world').value, $('mode').value);
  $('search').value = '';
  filterSamples($('mode').value === 'caption' ? longestCaption($('world').value).id : undefined);
  const textMode = ['caption', 'intro'].includes($('mode').value);
  $('world').disabled = ['intro', 'cover', 'quote'].includes($('mode').value);
  for (const id of ['search', 'sample', 'ko', 'local']) $(id).disabled = !textMode;
  $('previous').disabled = $('next').disabled = !textMode;
}
function useValues(values, message) {
  settings = normalizeSettings(values); dirty = JSON.stringify(settings) !== JSON.stringify(saved);
  renderControls(); refresh(); status(message);
}
let saving = false;
async function persist() {
  if (saving) return false;
  saving = true; $('apply').disabled = true; $('save-project').disabled = true;
  status('설정 저장 중…');
  try {
    const snapshot = await saveToolSettings('typography', STORAGE_KEY, settings);
    saved = snapshot; dirty = false; send(saved);
    status(window.__ECHO_OFFLINE_TOOLS__ ? '저장 완료 · 재실행·재부팅 후에도 유지됩니다.' : '이 브라우저에 저장 완료');
    return true;
  } catch (error) { status(`저장 실패: ${error.message} · 다시 저장해 주세요.`); return false; }
  finally { saving = false; $('apply').disabled = false; $('save-project').disabled = !(import.meta.env.DEV || window.__ECHO_OFFLINE_TOOLS__); }
}
$('world').append(...WORLDS.map(([id, label]) => new Option(label, id)));
for (const [id, label] of WORLDS) {
  const card = document.createElement('button'); card.className = 'gallery-card'; card.dataset.world = id;
  card.setAttribute('aria-label', `${label} 미리보기`);
  card.innerHTML = '<div class="stage"><div class="template-layer"></div></div><small></small>';
  card.querySelector('small').textContent = label;
  card.onclick = () => { $('world').value = id; loadSamples(); };
  $('gallery').append(card);
  installDifferenceText(card.querySelector('.stage'));
}
$('mode').onchange = () => { renderControls(); loadSamples(); };
$('world').onchange = loadSamples;
$('sample').onchange = chooseSample; $('search').oninput = () => filterSamples();
for (const id of ['ko', 'local']) $(id).oninput = () => refresh({ broadcast: false });
for (const [id, delta] of [['previous', -1], ['next', 1]]) $(id).onclick = () => {
  const length = $('sample').options.length; if (!length) return;
  $('sample').selectedIndex = ($('sample').selectedIndex + delta + length) % length; chooseSample();
};
$('guides').onchange = () => { stage.querySelector('.safe-guides').hidden = !$('guides').checked; };
$('resolution').onchange = () => refresh({ broadcast: false });
$('live').onchange = () => { send($('live').checked ? settings : saved); status($('live').checked ? '열린 전시 탭에 실시간 반영 중' : '전시 탭은 저장된 스타일로 복원됨'); };
$('apply').onclick = persist;
$('save-project').disabled = !(import.meta.env.DEV || window.__ECHO_OFFLINE_TOOLS__);
if (window.__ECHO_OFFLINE_TOOLS__) $('save-project').textContent = '전시 PC에 저장';
$('save-project').onclick = persist;
$('undo').onclick = () => useValues(saved, '저장된 스타일로 복원됨');
$('reset').onclick = () => useValues(TYPOGRAPHY_DEFAULTS, '프로젝트 기본값으로 복원 · 적용하려면 저장하세요.');
$('export').onclick = () => {
  const blob = new Blob([JSON.stringify(settings, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'echo-typography.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('import').onclick = () => $('import-file').click();
$('import-file').onchange = async () => {
  try { const file = $('import-file').files[0]; if (!file) return; if (file.size > 16384) throw new Error('설정 파일이 너무 큽니다.'); const value = JSON.parse(await file.text()); if (!value || !FIELDS.some(([key]) => typeof value[key] === 'number')) throw new Error('ECHO 스타일 설정 파일이 아닙니다.'); useValues(value, '설정 불러옴 · 적용하려면 저장하세요.'); }
  catch (error) { status(`불러오기 실패: ${error.message}`); }
  $('import-file').value = '';
};
function seekVideo() { if (Number.isFinite(video.duration)) video.currentTime = video.duration * Number($('video-position').value) / 100; }
video.onloadedmetadata = seekVideo;
$('video-position').oninput = () => { video.pause(); seekVideo(); $('play-video').textContent = '영상 재생'; };
$('play-video').onclick = async () => { if (video.paused) { try { await video.play(); $('play-video').textContent = '영상 정지'; } catch { status('영상 재생을 시작할 수 없습니다.'); } } else { video.pause(); $('play-video').textContent = '영상 재생'; } };
window.addEventListener('beforeunload', event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
window.addEventListener('pagehide', () => { if ($('live').checked) send(saved); channel?.close(); });
const observer = new ResizeObserver(() => refresh({ broadcast: false })); observer.observe(stage); observer.observe($('gallery'));
document.fonts.ready.then(() => refresh({ broadcast: false }));
renderControls(); loadSamples();
if (sessionStorage.getItem('echo:typography-project-saved') === '1') {
  sessionStorage.removeItem('echo:typography-project-saved');
  status(window.__ECHO_OFFLINE_TOOLS__ ? '전시 PC 저장 완료 · 재빌드가 필요 없습니다.' : '프로젝트 저장 완료 · 다음 실행과 빌드에 포함됩니다.');
}
