import { saveToolSettings } from '../exhibitionSettings.js';
import '../typography/tool.css';
import './webcamTool.css';
import { WEBCAM_DEFAULTS, WEBCAM_FIELDS, WEBCAM_STORAGE_KEY, WEBCAM_CHANNEL,
  normalizeWebcamSettings, readWebcamSettings, webcamFraming } from './webcamSettings.js';
import { observeWebcamPreview, refreshWebcamPreview } from './webcamOrientation.js';
import { WEBCAM_VIDEO_CONSTRAINTS } from './webcamConstraints.js';

const root = document.querySelector('#webcam-studio');
root.innerHTML = `
<header class="studio-header"><div class="brand"><small>PROJECT ECHO</small><h1>Webcam Studio</h1></div><div class="header-actions"><span id="status" role="status" aria-live="polite">저장된 웹캠 설정</span><button id="apply">전시 적용</button><button id="project" class="primary">프로젝트 저장</button></div></header>
<main class="webcam-layout"><aside class="panel"><section class="section stack"><h2>웹캠 구도</h2><p class="muted">확대·축소와 위치, 얼굴 갸름하게·눈 크기를 조절합니다. 인트로와 촬영 화면, 실제 촬영 사진에 함께 적용됩니다.</p><label><input id="live" type="checkbox" checked> 열린 촬영 화면에 실시간 미리보기</label></section><div id="controls"></div>
<section class="section stack"><h2>클릭으로 미세 조정</h2><div class="row"><button data-adjust="zoom:-0.05">− 축소</button><button data-adjust="zoom:0.05">＋ 확대</button></div><div class="direction-pad"><button data-adjust="offsetY:-2" aria-label="화면 위로 이동">↑</button><button data-adjust="offsetX:-2" aria-label="화면 왼쪽으로 이동">←</button><button id="center">중앙</button><button data-adjust="offsetX:2" aria-label="화면 오른쪽으로 이동">→</button><button data-adjust="offsetY:2" aria-label="화면 아래로 이동">↓</button></div></section>
<section class="stack"><div class="row"><button id="undo">저장 상태로</button><button id="reset">기본값으로</button></div><p class="muted">축소는 원본 배율(1배)까지 가능합니다. 위치는 빈 여백이 생기지 않는 범위에서 움직입니다. 1배에서 이동이 작으면 먼저 확대해 주세요.</p></section></aside>
<section class="webcam-viewport"><div class="camera-actions"><button id="camera">웹캠 켜기</button><button id="stop" disabled>웹캠 끄기</button><label><input id="guides" type="checkbox" checked> 정렬 가이드</label></div><div class="webcam-preview"><div class="demo-image" aria-label="구도 조절용 예시 이미지"><svg viewBox="0 0 1080 1920" xmlns="http://www.w3.org/2000/svg"><defs><pattern id="grid" width="120" height="120" patternUnits="userSpaceOnUse"><path d="M120 0H0V120" fill="none" stroke="#627b8133" stroke-width="3"/></pattern><linearGradient id="wall" x2="1" y2="1"><stop stop-color="#344b55"/><stop offset="1" stop-color="#162530"/></linearGradient></defs><path fill="url(#wall)" d="M0 0h1080v1920H0z"/><path fill="url(#grid)" d="M0 0h1080v1920H0z"/><path fill="#6c8d90" d="M210 1920v-550q0-290 330-290t330 290v550z"/><ellipse cx="540" cy="770" rx="185" ry="240" fill="#b7c9c2"/><path d="M355 720q-20-270 185-270t185 270q-80-150-185-150T355 720" fill="#273b43"/><path d="M464 810h20m112 0h20M490 920q50 40 100 0" fill="none" stroke="#607c7b" stroke-width="12" stroke-linecap="round"/></svg></div><video muted playsinline hidden aria-label="웹캠 실시간 미리보기"></video><div class="framing-guides"><i></i></div><span class="preview-label">좌우 반전 미리보기</span></div><p id="camera-status" role="status">예시 이미지 · 웹캠 켜기를 누르면 실제 화면을 볼 수 있습니다.</p></section>
<aside class="panel stack webcam-notes"><h2>적용과 저장</h2><p>슬라이더는 미리보기입니다. <b>전시 적용</b>을 누르면 이 브라우저·이 주소에 저장되어 다음 촬영에도 유지됩니다.</p><p><b>프로젝트 저장</b>은 다음 실행과 빌드의 기본값에도 포함합니다. 전시 PC 서버에서는 재빌드 없이 파일에 저장합니다.</p><p>얼굴 갸름하게는 0–100%, 눈 크기는 −50–100%로 조절합니다. 0%는 원본입니다. 웹캠을 켜면 얼굴을 인식해 미리보기와 새 촬영에 적용합니다.</p><p>사진을 촬영하기 전에 구도를 맞춰 주세요. 이미 촬영한 사진과 저장된 기록은 바뀌지 않습니다.</p><p>좌우 버튼은 화면에 보이는 방향으로 움직입니다. 원래 설치된 카메라의 90° 회전·좌우 반전은 유지됩니다.</p><p>웹캠 영상은 이 도구에서 전송하거나 기록하지 않습니다.</p><p id="summary" class="webcam-summary"></p></aside></main>`;
const $ = id => document.getElementById(id);
const video = root.querySelector('video'), preview = root.querySelector('.webcam-preview'), demo = root.querySelector('.demo-image');
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(WEBCAM_CHANNEL);
let settings = readWebcamSettings(), saved = { ...settings }, stream = null, cleanupPreview = null, generation = 0;
const controls = new Map();
function send(value) { channel?.postMessage({ type: 'webcam', settings: value }); }
function sync() {
  for (const [key, inputs] of controls) inputs.forEach(input => { input.value = settings[key]; });
  const crop = webcamFraming(1080, 1920, preview.clientWidth, preview.clientHeight, settings);
  demo.style.width = `${crop.width}px`; demo.style.height = `${crop.height}px`;
  demo.style.transform = `translate(-50%, -50%) translate(${crop.x}px, ${crop.y}px)`;
  if (stream) refreshWebcamPreview(video, settings);
  $('summary').textContent = `${settings.zoom.toFixed(2)}배 · X ${settings.offsetX}% · Y ${settings.offsetY}% · 갸름 ${settings.faceSlim}% · 눈 ${settings.eyeSize}%`;
}
function changed() { sync(); if ($('live').checked) send(settings); $('status').textContent = '미리보기 중 · 전시 적용을 눌러 저장하세요.'; }
for (const [key, label, min, max, step] of WEBCAM_FIELDS) {
  const field = document.createElement('label'); field.className = 'field';
  field.innerHTML = `<div class="field-heading"><span>${label} <small>${key === 'zoom' ? '배' : '%'}</small></span><input type="number" min="${min}" max="${max}" step="${step}" aria-label="${label} 수치"></div><input type="range" min="${min}" max="${max}" step="${step}" aria-label="${label}">`;
  const inputs = [...field.querySelectorAll('input')]; controls.set(key, inputs);
  inputs.forEach(input => { input.oninput = () => {
    if (input.value === '' || !input.validity.valid) return;
    settings = normalizeWebcamSettings({ ...settings, [key]: Number(input.value) }); changed();
  }; }); $('controls').append(field);
}
root.querySelectorAll('[data-adjust]').forEach(button => { button.onclick = () => {
  const [key, delta] = button.dataset.adjust.split(':');
  settings = normalizeWebcamSettings({ ...settings, [key]: Math.round((settings[key] + Number(delta)) * 100) / 100 }); changed();
}; });
$('center').onclick = () => { settings = { ...settings, offsetX: 0, offsetY: 0 }; changed(); };
$('reset').onclick = () => { settings = { ...WEBCAM_DEFAULTS }; changed(); };
$('undo').onclick = () => { settings = { ...saved }; changed(); $('status').textContent = '저장 상태로 복원됨'; };
$('live').onchange = () => send($('live').checked ? settings : saved);
let saving = false;
async function persist() {
  if (saving) return false;
  saving = true; $('apply').disabled = true; $('project').disabled = true;
  $('status').textContent = '설정 저장 중…';
  try {
    const snapshot = await saveToolSettings('webcam', WEBCAM_STORAGE_KEY, settings);
    saved = snapshot; send(saved);
    $('status').textContent = window.__ECHO_OFFLINE_TOOLS__ ? '저장 완료 · 재실행·재부팅 후에도 유지됩니다.' : '이 브라우저에 저장 완료';
    return true;
  } catch (error) { $('status').textContent = `저장 실패: ${error.message} · 다시 저장해 주세요.`; return false; }
  finally { saving = false; $('apply').disabled = false; $('project').disabled = !(import.meta.env.DEV || window.__ECHO_OFFLINE_TOOLS__); }
}
$('apply').onclick = persist;
$('project').disabled = !(import.meta.env.DEV || window.__ECHO_OFFLINE_TOOLS__);
if (window.__ECHO_OFFLINE_TOOLS__) $('project').textContent = '전시 PC에 저장';
$('project').onclick = persist;
function stopCamera() {
  generation++; cleanupPreview?.(); cleanupPreview = null;
  stream?.getTracks().forEach(track => track.stop()); stream = null;
  video.pause(); video.srcObject = null; video.hidden = true; demo.hidden = false;
  $('stop').disabled = true; $('camera').disabled = false;
  $('camera-status').textContent = '예시 이미지 · 웹캠을 사용하지 않고 있습니다.';
}
$('camera').onclick = async () => {
  const token = ++generation; $('camera').disabled = true;
  try {
    const next = await navigator.mediaDevices.getUserMedia({ video: WEBCAM_VIDEO_CONSTRAINTS, audio: false });
    if (token !== generation) { next.getTracks().forEach(track => track.stop()); return; }
    stream = next; video.srcObject = stream; await video.play();
    if (token !== generation) return;
    video.hidden = false; demo.hidden = true;
    cleanupPreview = observeWebcamPreview(video, () => settings);
    $('stop').disabled = false; $('camera-status').textContent = '실제 웹캠 · 촬영 화면과 같은 회전·구도로 표시 중';
  } catch (error) { stopCamera(); $('camera-status').textContent = `웹캠 연결 실패 (${error.name}) · 권한과 연결을 확인한 뒤 다시 눌러주세요.`; }
};
$('stop').onclick = stopCamera;
$('guides').onchange = () => { root.querySelector('.framing-guides').hidden = !$('guides').checked; };
const observer = new ResizeObserver(sync); observer.observe(preview); sync();
window.addEventListener('pagehide', () => { send(saved); stopCamera(); observer.disconnect(); channel?.close(); });
