import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { archiveDayAt, EXHIBITION_DAYS, scatteredArchiveKey, readExhibitionSession, startExhibitionDay, endExhibitionDay } from '../src/face/ExhibitionArchiveDay.js';
import { createArchiveBackup, crc32 } from '../src/face/ArchiveBackup.js';
import { createExhibitionSettingsHandler } from '../tools/exhibition-settings.mjs';

test('venue dates use Korean time and world keys isolate all four exhibition days', () => {
  assert.equal(archiveDayAt('2026-11-26T14:59:59Z'), '2026-11-26');
  assert.equal(archiveDayAt('2026-11-26T15:00:00Z'), '2026-11-27');
  assert.equal(new Set(EXHIBITION_DAYS.map(day => scatteredArchiveKey('SouthAfricaWorld', day))).size, 4);
});

test('operator starts each day manually, resumes it after restart and seals previous days', () => {
  const previous = globalThis.localStorage, values = new Map();
  globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  try {
    assert.equal(readExhibitionSession().activeDay, 'rehearsal');
    startExhibitionDay(EXHIBITION_DAYS[0]);
    assert.equal(readExhibitionSession().activeDay, EXHIBITION_DAYS[0]);
    startExhibitionDay(EXHIBITION_DAYS[0]); // Idempotent: never clears existing records.
    startExhibitionDay(EXHIBITION_DAYS[1]);
    assert.throws(() => startExhibitionDay(EXHIBITION_DAYS[0]), /이전 일차/);
    endExhibitionDay();
    assert.equal(readExhibitionSession().activeDay, 'rehearsal');
    assert.throws(() => startExhibitionDay(EXHIBITION_DAYS[1]), /마감된/);
    startExhibitionDay(EXHIBITION_DAYS[2]); startExhibitionDay(EXHIBITION_DAYS[3]); endExhibitionDay();
    assert.equal(readExhibitionSession().lastStartedDay, EXHIBITION_DAYS[3]);
  } finally { globalThis.localStorage = previous; }
});

test('daily ZIP preserves original bytes and portable world placement metadata', async () => {
  const original = new TextEncoder().encode('original PNG bytes');
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const blob = await createArchiveBackup({ day: EXHIBITION_DAYS[0],
    captures: [{ id: 9, blob: new Blob([original]), archiveDay: EXHIBITION_DAYS[0], capturedAt: 123, width: 480, height: 640 }],
    worlds: [{ world: '2026-11-27::NevadaWorld', worldName: 'NevadaWorld', cards: [{ id: 9, position: [1, 0, 2], quaternion: [0, 0, 0, 1] }],
      images: [{ id: 9, blob: new Blob([original]), width: 2, height: 3 }] }] });
  const bytes = new Uint8Array(await blob.arrayBuffer()), view = new DataView(bytes.buffer), entries = new Map();
  let offset = 0;
  while (view.getUint32(offset, true) === 0x04034b50) {
    const length = view.getUint32(offset + 18, true), nameLength = view.getUint16(offset + 26, true);
    const start = offset + 30 + nameLength;
    const name = new TextDecoder().decode(bytes.slice(offset + 30, start));
    const data = bytes.slice(start, start + length);
    assert.equal(crc32(data), view.getUint32(offset + 14, true));
    entries.set(name, data); offset = start + length;
  }
  assert.deepEqual(entries.get('captures/9.png'), original);
  assert.deepEqual(entries.get('worlds/NevadaWorld/9.png'), original);
  const manifest = JSON.parse(new TextDecoder().decode(entries.get('manifest.json')));
  assert.equal(manifest.day, EXHIBITION_DAYS[0]);
  assert.deepEqual(manifest.worlds[0].cards[0].position, [1, 0, 2]);
  assert.equal(manifest.captures[0].file, 'captures/9.png');
  assert.equal(view.getUint32(bytes.length - 22, true), 0x06054b50);
  assert.equal(view.getUint16(bytes.length - 12, true), 3);
});

test('offline settings save atomically, validate input and survive server restart without a rebuild', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'echo-settings-test-'));
  let handler = createExhibitionSettingsHandler(dir);
  const server = createServer(async (req, res) => {
    if (!await handler(req, res, new URL(req.url, 'http://localhost').pathname)) { res.writeHead(404); res.end(); }
  });
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const filters = JSON.parse(await readFile(new URL('../src/content/filter-defaults.json', import.meta.url)));
    const typography = JSON.parse(await readFile(new URL('../src/content/typography-defaults.json', import.meta.url)));
    const post = (kind, data, requestOrigin = origin) => fetch(`${origin}/__echo/${kind}`, { method: 'POST', headers: { Origin: requestOrigin, 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    assert.equal((await post('filters', filters, 'https://example.org')).status, 403);
    assert.equal((await post('filters', { ...filters, contrast: 999 })).status, 400);
    const results = await Promise.all([post('filters', { ...filters, contrast: 1.25 }), post('typography', { ...typography, captionKoSize: 100 })]);
    for (const result of results) assert.equal(result.status, 200);
    handler = createExhibitionSettingsHandler(dir);
    const script = await fetch(`${origin}/exhibition-settings.js`);
    assert.equal(script.headers.get('cache-control'), 'no-store');
    const content = await script.text();
    assert.match(content, /"contrast":1.25/); assert.match(content, /"captionKoSize":100/);
    assert.match(content, /__ECHO_OFFLINE_TOOLS__=true/);
    const disk = JSON.parse(await readFile(join(dir, 'exhibition-settings.json'), 'utf8'));
    assert.equal(disk.filters.contrast, 1.25); assert.equal(disk.typography.captionKoSize, 100);
  } finally { await new Promise(resolve => server.close(resolve)); await rm(dir, { recursive: true, force: true }); }
});
