export const EXHIBITION_DAYS = ['2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30'];
export const DDP_ARCHIVE_DAY = 'ddp';
export const EXHIBITION_SESSIONS = [...EXHIBITION_DAYS, DDP_ARCHIVE_DAY];
export const EXHIBITION_TIME_ZONE = 'Asia/Seoul';

// Fixed venue time, even if the operating system uses another timezone.
export function archiveDayAt(timestamp = Date.now()) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return 'legacy';
  return new Date(date.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export const ARCHIVE_DAY_STORAGE_KEY = 'echo:exhibition-day:v1';
const diskSession = globalThis.window?.__ECHO_OFFLINE_SETTINGS__?.session;
if (diskSession) {
  try { localStorage.setItem(ARCHIVE_DAY_STORAGE_KEY, JSON.stringify(diskSession)); } catch { /* Read disk fallback below. */ }
}
if (globalThis.window?.addEventListener) window.addEventListener('storage', event => {
  if (event.key !== ARCHIVE_DAY_STORAGE_KEY || !event.newValue || !window.__ECHO_OFFLINE_SETTINGS__) return;
  try { window.__ECHO_OFFLINE_SETTINGS__.session = JSON.parse(event.newValue); } catch { /* Ignore invalid notifications. */ }
});
export function readExhibitionSession() {
  try {
    const saved = globalThis.window?.__ECHO_OFFLINE_SETTINGS__?.session ?? JSON.parse(localStorage.getItem(ARCHIVE_DAY_STORAGE_KEY));
    return { activeDay: EXHIBITION_SESSIONS.includes(saved?.activeDay) ? saved.activeDay : 'rehearsal',
      lastStartedDay: EXHIBITION_SESSIONS.includes(saved?.lastStartedDay) ? saved.lastStartedDay : null };
  } catch {
    const saved = globalThis.window?.__ECHO_OFFLINE_SETTINGS__?.session;
    return { activeDay: EXHIBITION_SESSIONS.includes(saved?.activeDay) ? saved.activeDay : 'rehearsal',
      lastStartedDay: EXHIBITION_SESSIONS.includes(saved?.lastStartedDay) ? saved.lastStartedDay : null };
  }
}
function persistSession(session) {
  const commit = () => {
    if (globalThis.window?.__ECHO_OFFLINE_TOOLS__) {
      window.__ECHO_OFFLINE_SETTINGS__ ??= {};
      window.__ECHO_OFFLINE_SETTINGS__.session = session;
      try { localStorage.setItem(ARCHIVE_DAY_STORAGE_KEY, JSON.stringify(session)); } catch { /* Saved on PC. */ }
    } else localStorage.setItem(ARCHIVE_DAY_STORAGE_KEY, JSON.stringify(session));
  };
  if (!globalThis.window?.__ECHO_OFFLINE_TOOLS__) return commit();
  return (async () => {
    const response = await fetch('/__echo/session', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(session),
    });
    if (!response.ok) throw new Error(`전시 상태 PC 저장 실패 (HTTP ${response.status}) · 다시 시도해 주세요.`);
    commit();
  })();
}
export function startExhibitionDay(day) {
  if (!EXHIBITION_SESSIONS.includes(day)) throw new Error('전시 일차를 선택해 주세요.');
  const session = readExhibitionSession();
  if (session.lastStartedDay && day < session.lastStartedDay) throw new Error('보관된 이전 일차는 다시 열 수 없습니다.');
  if (session.activeDay === 'rehearsal' && day === session.lastStartedDay) throw new Error('마감된 일차는 보관 상태로 유지됩니다.');
  return persistSession({ activeDay: day, lastStartedDay: day });
}
export function endExhibitionDay() {
  const session = readExhibitionSession();
  return persistSession({ ...session, activeDay: 'rehearsal' });
}
export async function startExhibitionDayAfterSaving(day, flush) {
  if (!EXHIBITION_SESSIONS.includes(day)) throw new Error('전시 일차를 선택해 주세요.');
  await flush();
  await startExhibitionDay(day);
}
// All asynchronous writes remain pinned to the manually opened exhibition day.
export const SESSION_ARCHIVE_DAY = readExhibitionSession().activeDay;
// Display continuity does not change the day attached to new writes or logs.
export const exhibitionDisplayDays = day => {
  const index = EXHIBITION_DAYS.indexOf(day);
  return index >= 2 ? EXHIBITION_DAYS.slice(1, index + 1) : [day];
};
export const scatteredArchiveKey = (world, day) => `${day}::${world}`;

export function archiveDayLabel(day) {
  const session = readExhibitionSession();
  const index = EXHIBITION_DAYS.indexOf(day);
  if (day === 'rehearsal') return '리허설 · 전시와 별도 보관';
  const title = day === DDP_ARCHIVE_DAY ? 'DDP 전시' : index < 0 ? (day === 'legacy' ? '기존 날짜 미상 기록' : `${day} · 전시 외 기록`)
    : `${index + 1}일차 · ${day}`;
  return `${title}${day === session.activeDay ? ' · 누적 중' : session.lastStartedDay && day <= session.lastStartedDay ? ' · 보관' : EXHIBITION_SESSIONS.includes(day) ? ' · 예정' : ' · 보관'}`;
}
