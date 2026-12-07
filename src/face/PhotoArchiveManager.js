import { clearVisitorPhotoRecords, getVisitorPhotoArchiveSummary, listArchiveDays, readArchiveDay } from './VisitorPhotoArchive.js';
import { EXHIBITION_SESSIONS, archiveDayAt, archiveDayLabel, readExhibitionSession, startExhibitionDay, endExhibitionDay } from './ExhibitionArchiveDay.js';
import { createArchiveBackup } from './ArchiveBackup.js';
import { flushExhibitionTabs } from './ArchiveControl.js';

const $ = id => document.getElementById(id);
const status = $('status');
$('origin').textContent = location.origin;
let busy = false;
async function run(operation) {
  if (busy) return;
  busy = true;
  document.querySelectorAll('button').forEach(button => { button.disabled = true; });
  try { await operation(); }
  catch (error) { status.textContent = `처리 실패: ${error.message}`; }
  finally { busy = false; await refresh().catch(() => {}); }
}
async function downloadDay(day) {
  status.textContent = `${day} 기록을 ZIP으로 묶고 있습니다…`;
  const archive = await readArchiveDay(day);
  const blob = await createArchiveBackup(archive);
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = `ECHO-${day}.zip`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  status.textContent = `${day} 백업 다운로드를 요청했습니다. 다운로드 폴더에서 ZIP 저장 여부를 확인해 주세요.`;
}
async function refresh() {
  const [summary, savedDays] = await Promise.all([getVisitorPhotoArchiveSummary(), listArchiveDays()]);
  $('capture-count').textContent = String(summary.captures);
  $('world-count').textContent = String(summary.scatteredWorlds);
  const session = readExhibitionSession();
  $('active-day').textContent = session.activeDay === 'rehearsal' ? '리허설 모드 · 전시 기록과 분리됨' : archiveDayLabel(session.activeDay);
  const days = new Map(savedDays.map(day => [day.day, day]));
  for (const day of EXHIBITION_SESSIONS) if (!days.has(day)) days.set(day, { day, captures: 0, worlds: 0 });
  $('daily-archives').replaceChildren();
  for (const record of [...days.values()].sort((a,b) => a.day.localeCompare(b.day))) {
    const row = document.createElement('section'); row.className = 'day-row';
    const description = document.createElement('div'), title = document.createElement('strong'), count = document.createElement('p');
    title.textContent = archiveDayLabel(record.day); count.textContent = `사진 ${record.captures}장 · 월드 배치 ${record.worlds}개`;
    description.append(title,count); row.append(description);
    if (EXHIBITION_SESSIONS.includes(record.day)) {
      const start = document.createElement('button'); start.textContent = session.activeDay === record.day ? '누적 중' : record.day === 'ddp' ? 'DDP 전시 시작' : '전시 시작';
      start.disabled = busy || session.activeDay === record.day || (session.lastStartedDay && record.day <= session.lastStartedDay);
      start.onclick = () => run(async () => {
        if (record.day !== 'ddp' && record.day !== archiveDayAt() && !window.confirm(`${record.day} 일차를 시작합니다. 오늘 날짜와 다릅니다. 선택한 일차로 진행할까요?`)) return;
        status.textContent = '열린 전시 화면의 사진 배치를 저장하고 있습니다…';
        await flushExhibitionTabs();
        if (EXHIBITION_SESSIONS.includes(session.activeDay)) await downloadDay(session.activeDay);
        await startExhibitionDay(record.day);
        status.textContent = `${archiveDayLabel(record.day)}. 이전 기록은 보관되며 열린 전시 화면은 새 일차로 다시 시작합니다.`;
      });
      row.append(start);
    }
    const backup = document.createElement('button'); backup.textContent = 'ZIP 백업';
    backup.disabled = busy || !record.captures && !record.worlds;
    backup.onclick = () => run(async () => { await flushExhibitionTabs(); await downloadDay(record.day); });
    row.append(backup); $('daily-archives').append(row);
  }
  $('end-day').disabled = busy || session.activeDay === 'rehearsal';
  $('clear-all').disabled = busy || summary.captures === 0 && summary.scatteredWorlds === 0;
  $('protect-storage').disabled = busy;
}
$('end-day').onclick = () => run(async () => {
  const { activeDay } = readExhibitionSession();
  await flushExhibitionTabs(); await downloadDay(activeDay); await endExhibitionDay();
  status.textContent = `${activeDay} 마감 완료 · 기록은 보관됩니다. 다운로드 폴더에서 ZIP을 확인하고 별도 저장장치에도 복사해 주세요.`;
});
$('protect-storage').onclick = () => run(async () => {
  const persisted = await navigator.storage?.persist?.();
  const estimate = await navigator.storage?.estimate?.();
  status.textContent = `${persisted ? '브라우저 자동 정리로부터 보호되었습니다.' : '브라우저가 저장소 보호를 허용하지 않았습니다. ZIP 백업을 유지해 주세요.'}${estimate ? ` 사용량 ${Math.round(estimate.usage / 1048576)}MB / 한도 ${Math.round(estimate.quota / 1048576)}MB` : ''}`;
});
$('clear-all').onclick = () => run(async () => {
  if (window.prompt('보관한 전시 4일치·DDP와 리허설 기록까지 모두 삭제합니다. 먼저 ZIP 백업을 확인하세요. 삭제하려면 “모든 전시 기록 삭제”를 입력하세요.') !== '모든 전시 기록 삭제') return;
  await clearVisitorPhotoRecords({ includeExhibition: true });
  status.textContent = '모든 사진 기록을 삭제했습니다.';
});
window.addEventListener('storage', () => { if (!busy) void refresh(); });
setInterval(() => { if (!busy) void refresh().catch(() => {}); }, 10000);
refresh().then(() => { status.textContent = readExhibitionSession().activeDay === 'rehearsal'
  ? '전시 시작 전에 일차를 선택하세요. 시작한 순간부터 선택한 날짜에 누적합니다.'
  : `${archiveDayLabel(readExhibitionSession().activeDay)} · 재부팅 후에도 이어집니다. 마감하거나 다음 일차를 시작할 때까지 유지됩니다.`; })
  .catch(error => { status.textContent = `저장소를 읽을 수 없습니다: ${error.message}`; });
