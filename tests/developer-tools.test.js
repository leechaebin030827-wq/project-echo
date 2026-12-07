import test from 'node:test';
import assert from 'node:assert/strict';
import { ArchiveWriteMonitor } from '../src/face/ArchiveWriteMonitor.js';
import { recordingStatus } from '../src/ui/DeveloperToolsState.js';
import { readExhibitionSession, startExhibitionDayAfterSaving } from '../src/face/ExhibitionArchiveDay.js';

const active = {
  session: { activeDay: '2026-11-27' }, pinnedDay: '2026-11-27',
  writes: { pending: 0, lastError: null, developerPhotoSession: false },
  archive: { captures: 0, worlds: 0 },
};

test('selecting a date is ready to record, not a claim that a photo was saved', () => {
  assert.equal(recordingStatus(active).tone, 'ready');
  assert.match(recordingStatus(active).title, /첫 저장 대기/);
  assert.equal(recordingStatus({ ...active, archive: { captures: 1, worlds: 0 } }).tone, 'saved');
  assert.equal(recordingStatus({ ...active, archive: { captures: 0, worlds: 1 } }).tone, 'saved');
});

test('pending, failures, test captures and a stale page override a previous successful save', () => {
  const saved = { ...active, archive: { captures: 3, worlds: 2 } };
  assert.equal(recordingStatus({ ...saved, writes: { ...active.writes, pending: 1 } }).tone, 'waiting');
  assert.equal(recordingStatus({ ...saved, error: 'storage unavailable' }).tone, 'error');
  assert.equal(recordingStatus({ ...saved, writes: { ...active.writes, lastError: 'quota exceeded' } }).tone, 'error');
  assert.match(recordingStatus({ ...saved, writes: { ...active.writes, developerPhotoSession: true } }).title, /전시 저장 제외/);
  assert.equal(recordingStatus({ ...saved, pinnedDay: 'rehearsal' }).tone, 'waiting');
  assert.equal(recordingStatus({ ...active, session: { activeDay: 'rehearsal' }, pinnedDay: 'rehearsal' }).tone, 'idle');
});

test('a pending transaction cannot report a completed write or finish a flush early', async () => {
  const monitor = new ArchiveWriteMonitor();
  let commit, flushed = false;
  const gate = new Promise(resolve => { commit = resolve; });
  const write = monitor.run('capture', () => gate);
  const flush = monitor.flush().then(() => { flushed = true; });
  await Promise.resolve();
  assert.equal(monitor.read().pending, 1); assert.equal(monitor.read().lastSavedAt, null);
  assert.equal(flushed, false);
  commit(42); assert.equal(await write, 42); await flush;
  assert.equal(monitor.read().pending, 0); assert.ok(monitor.read().lastSavedAt > 0);
});

test('layout success cannot hide a failed original capture, while retrying that capture can recover', async () => {
  const monitor = new ArchiveWriteMonitor();
  await assert.rejects(monitor.run('capture', () => { throw new Error('quota exceeded'); }));
  await monitor.run('layout', () => {});
  assert.equal(monitor.read().lastError, 'quota exceeded');
  await assert.rejects(monitor.flush(), /quota exceeded/);
  await monitor.run('capture', () => 7); await monitor.flush();
  assert.equal(monitor.read().lastError, null);
  const ignored = new ArchiveWriteMonitor();
  await ignored.run('capture', () => null, () => false);
  assert.equal(ignored.read().lastSavedAt, null);
});

test('exhibition day changes only after successful saves and leaves the current day intact on failure', async () => {
  const previous = globalThis.localStorage, values = new Map();
  globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  try {
    await assert.rejects(startExhibitionDayAfterSaving('2026-11-27', async () => { throw new Error('save failed'); }), /save failed/);
    assert.equal(readExhibitionSession().activeDay, 'rehearsal');
    await startExhibitionDayAfterSaving('2026-11-27', async () => { assert.equal(readExhibitionSession().activeDay, 'rehearsal'); });
    assert.equal(readExhibitionSession().activeDay, '2026-11-27');
    await assert.rejects(startExhibitionDayAfterSaving('2026-11-28', async () => { throw new Error('pending save failed'); }));
    assert.equal(readExhibitionSession().activeDay, '2026-11-27');
  } finally { globalThis.localStorage = previous; }
});
