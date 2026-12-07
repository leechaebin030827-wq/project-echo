const $ = id => document.getElementById(id);
const labels = { nevada: '네바다', hamina: '하미나', lightcable: '태평양', kobe: '고베', southafrica: '남아프리카',
  INTRO_START: '관람 시작', NARRATION_1: '첫 나레이션', CAMERA: '촬영 화면', CAPTURE_CONFIRM: '촬영 완료·확인', NARRATION_2: '촬영 후 나레이션', LOADING: '월드 로딩', INTRO_COMPLETE: '인트로 완료' };
const name = value => labels[value] || value || '인트로';
const percent = value => value == null ? '—' : `${(value * 100).toFixed(1)}%`;
let report;
if (window.__ECHO_OFFLINE_SETTINGS__?.session?.activeDay === 'ddp') $('day').value = 'ddp';
function table(host, headers, rows) {
  const el = document.createElement('table'), head = document.createElement('thead'), body = document.createElement('tbody');
  const tr = document.createElement('tr'); for (const title of headers) { const th = document.createElement('th'); th.textContent = title; tr.append(th); } head.append(tr);
  for (const cells of rows) { const row = document.createElement('tr'); for (const value of cells) { const td = document.createElement('td'); td.textContent = value; row.append(td); } body.append(row); }
  el.append(head, body); host.replaceChildren(el);
}
async function load(raw = false) {
  const response = await fetch(`/__echo/analytics/report?day=${encodeURIComponent($('day').value)}${raw ? '&raw=1' : ''}`, { cache: 'no-store' });
  if (!response.ok) throw new Error('로그 서버 응답 실패');
  return response.json();
}
async function refresh() {
  try {
    report = await load();
    for (const day of report.days) if (![...$('day').options].some(option => option.value === day)) $('day').add(new Option(day === 'rehearsal' ? '리허설' : day, day));
    $('stats').replaceChildren();
    for (const [title, value] of [['참여 세션', report.sessions], ['완주', report.completed], ['진행 중', report.active], ['이탈률', percent(report.dropoutRate)]]) {
      const item = document.createElement('div'); item.className = 'stat'; const count = document.createElement('strong'); count.textContent = value; item.append(count, title); $('stats').append(item);
    }
    table($('reach'), ['월드', '도달 세션', '참여 대비'], ['nevada','hamina','lightcable','kobe','southafrica'].map(world => [name(world), report.reach[world] || 0, percent(report.sessions ? (report.reach[world] || 0) / report.sessions : null)]));
    table($('dropoffs'), ['마지막 지점', '종료·중단 세션'], Object.entries(report.dropoffs).map(([point, count]) => [name(point), count]));
    table($('clicks'), ['월드 / 클릭 대상', '클릭 수'], Object.entries(report.clicks).sort((a,b) => b[1]-a[1]));
    table($('sessions'), ['시작 (한국 시간)', '일차', '마지막 지점', '도달 월드', '월드별 시간', '관람 추정', '클릭', '종료 사유'], report.rows.map(row => [new Date(row.startedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }), row.day === 'ddp' ? 'DDP' : row.day, name(row.lastWorld || row.lastStage), row.worlds.map(name).join(' → '), Object.entries(row.worldTimeMs).map(([world, ms]) => `${name(world)} ${Math.round(ms / 1000)}초`).join(' / '), `${Math.round(row.activeEstimateMs / 1000)}초`, row.clicks, row.endReason || row.status]));
    $('status').textContent = '저장된 기록 기준입니다. 전시 중 자동 조회하지 않으며, 새로고침 버튼으로 갱신합니다.';
  } catch (error) { $('status').textContent = error.message; }
}
function download(content, filename, type) {
  const url = URL.createObjectURL(new Blob([content], { type })), link = document.createElement('a');
  link.href = url; link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
}
$('refresh').onclick = refresh; $('day').onchange = refresh;
$('csv').onclick = async () => {
  try {
    const current = await load();
    const columns = ['session','day','startedAt','lastAt','lastStage','lastWorld','worlds','worldTimeMs','elapsedMs','activeEstimateMs','clicks','endReason','status'];
    const cell = value => '"' + String(Array.isArray(value) ? value.join(' > ') : value && typeof value === 'object' ? JSON.stringify(value) : value ?? '').replaceAll('"','""').replace(/^[=+@-]/, "'$&") + '"';
    download('\uFEFF' + [columns, ...current.rows.map(row => columns.map(key => row[key]))].map(row => row.map(cell).join(',')).join('\r\n'), `ECHO-UX-${$('day').value || 'all'}-sessions.csv`, 'text/csv;charset=utf-8');
  } catch (error) { $('status').textContent = error.message; }
};
$('raw').onclick = async () => { try { download(JSON.stringify(await load(true), null, 2), `ECHO-UX-${$('day').value || 'all'}-events.json`, 'application/json'); } catch (error) { $('status').textContent = error.message; } };
void refresh();
