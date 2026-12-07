import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createExhibitionSettingsHandler } from '../tools/exhibition-settings.mjs';
import { readToolSettings, saveToolSettings } from '../src/exhibitionSettings.js';

test('latest PC setting wins over stale browser values; failed disk writes do not report success', async () => {
  const before = { window: globalThis.window, localStorage: globalThis.localStorage, fetch: globalThis.fetch };
  const cached = new Map([['webcam', JSON.stringify({ zoom: 1 })]]);
  globalThis.localStorage = { getItem: key => cached.get(key) ?? null, setItem: (key, value) => cached.set(key, value) };
  globalThis.window = { __ECHO_OFFLINE_TOOLS__: true, __ECHO_OFFLINE_SETTINGS__: { webcam: { zoom: 1.66 } } };
  try {
    assert.deepEqual(readToolSettings('webcam', 'webcam', {}, x => x), { zoom: 1.66 });
    globalThis.fetch = async () => ({ ok: false, status: 500 });
    await assert.rejects(saveToolSettings('webcam', 'webcam', { zoom: 2 }), /PC 저장 실패/);
    assert.deepEqual(readToolSettings('webcam', 'webcam', {}, x => x), { zoom: 1.66 });
    globalThis.fetch = async (url, options) => {
      assert.equal(url, '/__echo/webcam'); assert.deepEqual(JSON.parse(options.body), { zoom: 2 });
      return { ok: true };
    };
    await saveToolSettings('webcam', 'webcam', { zoom: 2 });
    assert.deepEqual(readToolSettings('webcam', 'webcam', {}, x => x), { zoom: 2 });
  } finally { Object.assign(globalThis, before); }
});

test('selected day survives browser and server restarts and stays pinned until explicit close', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'echo-session-persistence-'));
  const before = { window: globalThis.window, localStorage: globalThis.localStorage, fetch: globalThis.fetch };
  let handler = createExhibitionSettingsHandler(directory), values = new Map();
  const request = async (path, body) => {
    const req = Readable.from(body ? [body] : []);
    req.method = body ? 'POST' : 'GET';
    req.headers = { origin: 'http://127.0.0.1:5180', host: '127.0.0.1:5180', 'content-type': 'application/json' };
    const res = { status: 0, writeHead(code) { this.status = code; }, end(text) { this.body = text; } };
    await handler(req, res, path);
    return res;
  };
  globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  globalThis.window = { __ECHO_OFFLINE_TOOLS__: true, __ECHO_OFFLINE_SETTINGS__: {} };
  globalThis.fetch = async (path, options) => {
    const res = await request(path, options.body);
    return { ok: res.status === 200, status: res.status };
  };
  try {
    const day = await import('../src/face/ExhibitionArchiveDay.js?session-start');
    assert.equal(day.SESSION_ARCHIVE_DAY, 'rehearsal');
    const workingFetch = globalThis.fetch;
    globalThis.fetch = async () => ({ ok: false, status: 500 });
    await assert.rejects(day.startExhibitionDay('2026-11-27'), /PC 저장 실패/);
    assert.equal(day.readExhibitionSession().activeDay, 'rehearsal', 'failed starts must not activate recording');
    globalThis.fetch = workingFetch;
    await day.startExhibitionDayAfterSaving('2026-11-27', async () => {});
    const saved = JSON.parse(await readFile(join(directory, 'exhibition-settings.json'), 'utf8'));
    assert.equal(saved.session.activeDay, '2026-11-27');
    // A restarted server and an empty browser cache restore the selected date from disk.
    handler = createExhibitionSettingsHandler(directory);
    const script = await request('/exhibition-settings.js');
    const runtime = JSON.parse(script.body.split('window.__ECHO_OFFLINE_SETTINGS__=')[1].slice(0, -1));
    values = new Map(); window.__ECHO_OFFLINE_SETTINGS__ = runtime;
    const resumed = await import('../src/face/ExhibitionArchiveDay.js?session-resume');
    assert.equal(resumed.SESSION_ARCHIVE_DAY, '2026-11-27');
    assert.equal(resumed.readExhibitionSession().activeDay, '2026-11-27');
    values.set(resumed.ARCHIVE_DAY_STORAGE_KEY, JSON.stringify({ activeDay: 'rehearsal', lastStartedDay: null }));
    assert.equal(resumed.readExhibitionSession().activeDay, '2026-11-27', 'stale browser storage cannot override the restored PC session');
    assert.equal(resumed.archiveDayAt('2026-11-29T00:00:00Z'), '2026-11-29');
    assert.equal(resumed.SESSION_ARCHIVE_DAY, '2026-11-27', 'calendar time never changes the selected archive');
    await resumed.endExhibitionDay();
    assert.equal(resumed.readExhibitionSession().activeDay, 'rehearsal');
    assert.equal(JSON.parse(await readFile(join(directory, 'exhibition-settings.json'), 'utf8')).session.activeDay, 'rehearsal');
    assert.equal((await request('/__echo/session', JSON.stringify(saved.session))).status, 400, 'closed days remain sealed on disk');
    await resumed.startExhibitionDay('2026-11-28');
    assert.equal(resumed.readExhibitionSession().activeDay, '2026-11-28');
    await resumed.startExhibitionDay('2026-11-30');
    await resumed.startExhibitionDayAfterSaving('ddp', async () => {});
    handler = createExhibitionSettingsHandler(directory);
    const ddpScript = await request('/exhibition-settings.js');
    window.__ECHO_OFFLINE_SETTINGS__ = JSON.parse(ddpScript.body.split('window.__ECHO_OFFLINE_SETTINGS__=')[1].slice(0, -1));
    values = new Map();
    const ddp = await import('../src/face/ExhibitionArchiveDay.js?ddp-resume');
    assert.equal(ddp.SESSION_ARCHIVE_DAY, 'ddp');
    assert.deepEqual(ddp.exhibitionDisplayDays('ddp'), ['ddp']);
    assert.match(ddp.archiveDayLabel('ddp'), /DDP 전시 · 누적 중/);
    assert.throws(() => ddp.startExhibitionDay('2026-11-30'), /이전 일차/);
    assert.equal((await request('/__echo/session', JSON.stringify({activeDay:'2026-11-30',lastStartedDay:'2026-11-30'}))).status, 400);

  } finally { Object.assign(globalThis, before); await rm(directory, { recursive: true, force: true }); }
});
