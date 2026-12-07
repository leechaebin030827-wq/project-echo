import { saveToolSettings } from '../exhibitionSettings.js';
import '../style.css';
import '../intro/intro.css';
import '../typography/typography.css';
import '../typography/tool.css';
import './filters.css';
import './tool.css';
import { FILTER_FIELDS, FILTER_DEFAULTS, FILTER_CHANNEL, FILTER_STORAGE_KEY, normalizeFilters, applyFilters, readSavedFilters, mountProjectFilters } from './filters.js';
import { installDifferenceText } from './differenceText.js';
import { installTypography } from '../typography/settings.js';
import { WORLDS, longestCaption, worldPreviewUrl } from '../typography/catalog.js';
import { renderTemplate } from '../typography/preview.js';
import { CrtTextureOverlay } from '../ui/CrtTextureOverlay.js';
import { VintageFilmOverlay } from '../ui/VintageFilmOverlay.js';
import { createIntroVisualLayer } from '../intro/IntroVisualLayer.js';
import { CAPTIONS } from '../intro/config.js';

installTypography();
const root = document.querySelector('#filter-studio'); root.className = 'studio filter-studio';
root.innerHTML = `
<header class="studio-header"><div class="brand"><small>PROJECT ECHO</small><h1>Filter Studio</h1></div><div class="header-actions"><a href="/typography-tool.html" target="_blank" rel="noopener">자막 도구</a><span id="status" role="status" aria-live="polite">프로젝트 공통 마감 필터</span><button id="apply">전시 적용</button><button id="save-project" class="primary">프로젝트 저장</button></div></header>
<main class="studio-layout">
<aside class="panel left"><section class="section stack"><h2>전체 화면 필터</h2><label><input type="checkbox" id="enabled"> 공통 필터 사용</label><label><input type="checkbox" id="live"> 열린 전시 탭에도 실시간 적용</label><small>인트로·촬영·모든 월드에 동일하게 적용합니다. 월드마다 고유한 조명과 3D 후처리 위에 더하는 최종 마감입니다.</small></section>
<div id="controls"></div>
<section class="stack"><div class="row"><button id="undo">저장 상태로</button><button id="reset">프로젝트 기본값</button></div><div class="row"><button id="export">JSON 내보내기</button><button id="import">JSON 불러오기</button></div><input type="file" id="import-file" accept=".json,application/json" hidden><small>전시 적용과 저장은 PC에 기록됩니다. 마지막 저장값으로 다음 실행과 오프라인 전시를 엽니다.</small></section></aside>
<section class="viewport-area"><div class="preview-toolbar"><select id="scene" aria-label="미리보기 장면"></select><select id="template" aria-label="텍스트 미리보기"><option value="caption">최장 자막</option><option value="entry">진입 빅텍스트</option></select></div><div class="preview-wrap"><div id="preview-stage" class="stage"><iframe class="scene-frame" title="실제 월드 배경" tabindex="-1"></iframe><div class="intro-preview-host" hidden></div><video class="scene-video" muted playsinline loop hidden></video><div class="template-layer"></div></div></div>
<div class="motion-row"><label><input type="checkbox" id="before"> 공통 필터 끄고 비교</label><label><input type="checkbox" id="freeze"> 장면 정지</label></div><p id="scene-status" class="preview-caption">장면을 불러오는 중…</p></section>
<aside class="panel right"><section class="section stack"><h2>다양한 장면으로 확인</h2><div id="scene-grid" class="scene-grid"></div><label id="seek-label" hidden>영상 프레임<input id="seek" type="range" min="0" max="99.8" step=".1" value="35"></label><small id="time-label"></small></section>
<section class="section stack"><h2>빠른 비교</h2><button id="neutral">공통 필터 끄기</button><button id="mono">흑백으로 미리보기</button><button id="contrast-preset">대비 올려 미리보기</button><p class="help">프리셋도 저장 전에는 이 미리보기에만 적용됩니다. ‘공통 필터 끄고 비교’는 같은 장면에서 조정 전의 3D 후처리만 확인합니다.</p></section>
<section class="section stack"><h2>현재 화면</h2><p id="summary" class="metric"></p><p class="help">저장한 자막 설정과 모든 텍스트의 Difference 효과를 함께 확인합니다. 필터를 꺼도 텍스트 Difference는 유지됩니다.</p><p class="help">인트로 나레이션은 실제 인트로 WebGL 후처리로 표시합니다. 표지는 원본 영상과 SVG 텍스트를 표시합니다. 카메라·마이크 권한을 요청하지 않습니다.</p></section>
</aside></main>`;
const $ = id => document.getElementById(id);
const stage = $('preview-stage'); const frame = stage.querySelector('iframe');
const video = stage.querySelector('video'); const introHost = stage.querySelector('.intro-preview-host');
new CrtTextureOverlay(stage); new VintageFilmOverlay(stage); mountProjectFilters(stage); installDifferenceText(stage);
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(FILTER_CHANNEL);
let settings = readSavedFilters(); let saved = { ...settings }; let dirty = false;
let intro = null; let sceneToken = 0; let currentScene = ''; let backgroundUrl = ''; let frameId = 0;
const controls = new Map();
const scenes = [...WORLDS.map(([id, label]) => ({ id, label, kind: 'world' })),
  { id:'intro1', label:'인트로 나레이션 1', kind:'intro' }, { id:'intro2', label:'인트로 나레이션 2', kind:'intro' }, { id:'cover', label:'인트로 표지', kind:'cover' }];
const groups = [ ['색과 선명도', ['brightness','contrast','saturation','hue','grayscale','sepia','blur']], ['빛 · 색조 · 필름', ['lightLift','tintStrength','vignette','filmGrain','stageScan']], ['CRT 화면', ['crtCurvature','crtScan','crtMask','crtGlow','crtRoll','crtRollSeconds','crtGlass']] ];
function status(text) { $('status').textContent = text; }
function send(values) { channel?.postMessage({type:'filters',settings:values}); }
function syncControls() {
  $('enabled').checked = Boolean(settings.enabled);
  for (const [key,[number,range]] of controls) number.value = range.value = settings[key];
  $('tint-color').value = '#' + ['tintR','tintG','tintB'].map(key => Math.round(settings[key]).toString(16).padStart(2,'0')).join('');
}
function refresh({ broadcast = true } = {}) {
  applyFilters($('before').checked ? {...settings,enabled:0} : settings, stage);
  dirty = JSON.stringify(settings) !== JSON.stringify(saved);
  $('summary').textContent = `${$('before').checked || !settings.enabled ? '공통 필터 OFF' : '공통 필터 ON'} · 밝기 ${settings.brightness.toFixed(2)} · 대비 ${settings.contrast.toFixed(2)} · 채도 ${settings.saturation.toFixed(2)}`;
  if (broadcast && $('live').checked) send(settings);
}
function changed() { $('before').checked = false; refresh(); status(dirty ? '수정 중 · 아직 저장하지 않음' : '저장된 필터'); }
for (const [title, keys] of groups) {
  const section = document.createElement('details'); section.className = 'filter-group'; section.open = true;
  const summary = document.createElement('summary'); summary.textContent = title; section.append(summary);
  for (const key of keys) {
    const [,label,min,max,step,unit] = FILTER_FIELDS.find(item => item[0] === key);
    const field = document.createElement('label'); field.className = 'field';
    field.innerHTML = `<div class="field-heading"><span>${label} <small>${unit}</small></span><input type="number" min="${min}" max="${max}" step="${step}" aria-label="${label} 수치"></div><input type="range" min="${min}" max="${max}" step="${step}" aria-label="${label}">`;
    const [number,range] = field.querySelectorAll('input'); controls.set(key,[number,range]);
    for (const input of [number,range]) input.oninput = () => {
      if (input.value === '' || !input.validity.valid) return;
      settings = normalizeFilters({...settings,[key]:Number(input.value)}); number.value = range.value = settings[key]; changed();
    };
    section.append(field);
    if (key === 'tintStrength') {
      const color = document.createElement('label'); color.className = 'color-row'; color.innerHTML = '틴트 색상<input type="color" id="tint-color" aria-label="틴트 색상">'; section.append(color);
    }
  }
  $('controls').append(section);
}
$('tint-color').oninput = event => {
  const hex = event.target.value.slice(1);
  settings = normalizeFilters({...settings, tintR:parseInt(hex.slice(0,2),16),tintG:parseInt(hex.slice(2,4),16),tintB:parseInt(hex.slice(4,6),16)}); changed();
};
function template() {
  const scene = scenes.find(item => item.id === $('scene').value);
  const isWorld = scene.kind === 'world';
  const mode = isWorld ? $('template').value : scene.kind === 'cover' ? 'cover' : 'intro';
  let sample;
  if (isWorld) sample = longestCaption(scene.id);
  else {
    const cues = CAPTIONS[scene.id === 'intro2' ? 'narration2' : 'narration1'];
    sample = [...cues].sort((a,b) => b.ko.length-a.ko.length)[0];
  }
  renderTemplate(stage,{mode,world:isWorld?scene.id:'nevada',ko:sample.ko,local:sample.local ?? sample.en ?? ''});
  if (scene.kind === 'cover') stage.querySelector('.start-title__camera-array')?.prepend(video);
}
function setMotion() {
  const paused = $('freeze').checked;
  stage.classList.toggle('freeze-finish', paused);
  frame.contentWindow?.postMessage({type:'echo:preview-motion',paused},location.origin);
  if ($('scene').value === 'cover') {
    if (paused) video.pause(); else video.play().catch(() => {});
  }
  intro?.freezePreview(paused);
}
async function changeScene() {
  const token = ++sceneToken; const scene = scenes.find(item => item.id === $('scene').value);
  $('scene-status').textContent = `${scene.label} 불러오는 중…`;
  $('template').disabled = scene.kind !== 'world';
  $('seek-label').hidden = scene.kind === 'world'; $('time-label').textContent = '';
  for (const button of $('scene-grid').children) button.classList.toggle('active',button.dataset.scene === scene.id);
  // Keep the video element alive when the shared SVG template is rebuilt.
  stage.insertBefore(video,stage.querySelector('.template-layer'));
  if (scene.id !== currentScene) { intro?.destroy(); intro = null; }
  currentScene = scene.id;
  frame.hidden = scene.kind !== 'world'; video.hidden = scene.kind !== 'cover'; introHost.hidden = scene.kind !== 'intro';
  if (scene.kind === 'world') {
    video.pause();
    const url = worldPreviewUrl(scene.id);
    if (url !== backgroundUrl) { frame.src = url; backgroundUrl = url; }
    $('scene-status').textContent = `${scene.label} · 실제 월드 + 공통 필터 · 최장 자막/진입 빅텍스트`;
  } else {
    frame.removeAttribute('src'); backgroundUrl = '';
    if (scene.kind === 'intro') {
      video.pause();
      intro ??= createIntroVisualLayer(introHost); introHost.append(intro.element);
      try {
        const duration = await intro.previewNarration(scene.id === 'intro2' ? 2 : 1,Number($('seek').value)/100);
        if (token !== sceneToken) return;
        $('time-label').textContent = `영상 ${duration.toFixed(1)}초 · 슬라이더로 프레임 선택`;
        $('scene-status').textContent = `${scene.label} · 실제 인트로 후처리 + 공통 필터 · 무음 정지 프레임`;
      } catch (error) { if (token === sceneToken) $('scene-status').textContent = error.message; }
    } else {
      video.src = '/intro/assets/opening/opening-background-pingpong.mp4'; video.load();
      $('scene-status').textContent = '원본 표지 영상 + SVG 텍스트 + 공통 필터';
    }
  }
  if (token !== sceneToken) return;
  template(); refresh({broadcast:false}); setMotion();
}
function use(values,message) { settings = normalizeFilters(values); $('before').checked = false; syncControls(); refresh(); status(message); }
let saving = false;
async function persist() {
  if (saving) return false;
  saving = true; $('apply').disabled = true; $('save-project').disabled = true;
  status('설정 저장 중…');
  try {
    const snapshot = await saveToolSettings('filters', FILTER_STORAGE_KEY, settings);
    saved = snapshot; dirty = false; send(saved);
    status(window.__ECHO_OFFLINE_TOOLS__ ? '저장 완료 · 재실행·재부팅 후에도 유지됩니다.' : '이 브라우저에 저장 완료');
    return true;
  } catch (error) { status(`저장 실패: ${error.message} · 다시 저장해 주세요.`); return false; }
  finally { saving = false; $('apply').disabled = false; $('save-project').disabled = !(import.meta.env.DEV || window.__ECHO_OFFLINE_TOOLS__); }
}
for (const scene of scenes) {
  $('scene').append(new Option(scene.label,scene.id));
  const button = document.createElement('button'); button.type='button'; button.dataset.scene=scene.id;
  const name = document.createElement('span'); name.textContent=scene.label;
  const small = document.createElement('small'); small.textContent=scene.kind==='world'?'실제 3D 월드':scene.kind==='intro'?'실제 인트로 후처리':'영상 + SVG';
  button.append(name,small); button.onclick=()=>{$('scene').value=scene.id;changeScene();}; $('scene-grid').append(button);
}
$('scene').onchange=changeScene; $('template').onchange=()=>{template();refresh({broadcast:false});};
$('enabled').onchange=()=>{settings.enabled=$('enabled').checked?1:0;changed();};
$('before').onchange=()=>refresh({broadcast:false}); $('freeze').onchange=setMotion;
frame.onload=()=>setMotion();
$('seek').oninput=()=>{const fraction=Number($('seek').value)/100;if(intro)intro.seekPreview(fraction);else if(Number.isFinite(video.duration)){video.pause();video.currentTime=video.duration*fraction;}};
video.onloadedmetadata=()=>{video.currentTime=video.duration*Number($('seek').value)/100;if(!$('freeze').checked)video.play().catch(()=>{});};
$('live').onchange=()=>{send($('live').checked?settings:saved);status($('live').checked?'열린 전시 탭에 실시간 반영 중':'전시 탭은 저장된 필터로 복원됨');};
$('undo').onclick=()=>use(saved,'저장 상태로 복원됨'); $('reset').onclick=()=>use(FILTER_DEFAULTS,'프로젝트 기본값 · 적용하려면 저장하세요.');
$('neutral').onclick=()=>use({...settings,enabled:0},'공통 필터를 끈 미리보기');
$('mono').onclick=()=>use({...settings,enabled:1,grayscale:1},'흑백 미리보기 · 적용하려면 저장하세요.');
$('contrast-preset').onclick=()=>use({...settings,enabled:1,contrast:1.25},'고대비 미리보기 · 적용하려면 저장하세요.');
$('apply').onclick=persist; $('save-project').disabled=!(import.meta.env.DEV || window.__ECHO_OFFLINE_TOOLS__);
if (window.__ECHO_OFFLINE_TOOLS__) $('save-project').textContent = '전시 PC에 저장';
$('save-project').onclick = persist;
$('export').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(settings,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='echo-project-filters.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('import').onclick=()=>$('import-file').click();
$('import-file').onchange=async()=>{try{const file=$('import-file').files[0];if(!file)return;if(file.size>16384)throw new Error('파일이 너무 큽니다.');const value=JSON.parse(await file.text());if(!value||!FILTER_FIELDS.some(([key])=>typeof value[key]==='number'))throw new Error('ECHO 필터 설정 파일이 아닙니다.');use(value,'필터 불러옴 · 적용하려면 저장하세요.');}catch(error){status(`불러오기 실패: ${error.message}`);}$('import-file').value='';};
const resize=new ResizeObserver(()=>{cancelAnimationFrame(frameId);frameId=requestAnimationFrame(template);});resize.observe(stage);
document.fonts.ready.then(template);
document.documentElement.addEventListener('echo:typography-change',()=>{cancelAnimationFrame(frameId);frameId=requestAnimationFrame(template);});
window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
window.addEventListener('pagehide',()=>{if($('live').checked)send(saved);channel?.close();intro?.destroy();resize.disconnect();});
syncControls();changeScene();
if(sessionStorage.getItem('echo:filter-project-saved')){sessionStorage.removeItem('echo:filter-project-saved');status(window.__ECHO_OFFLINE_TOOLS__ ? '전시 PC 저장 완료 · 재빌드가 필요 없습니다.' : '프로젝트 저장 완료 · 다음 실행과 빌드에 포함됩니다.');}
