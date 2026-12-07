import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WEBCAM_DEFAULTS, normalizeWebcamSettings, webcamFraming } from '../src/face/webcamSettings.js';
import { captureOrientedWebcam } from '../src/face/webcamOrientation.js';
import { createExhibitionSettingsHandler } from '../tools/exhibition-settings.mjs';

test('invalid webcam settings fall back safely and extreme positions cannot reveal empty edges', () => {
  assert.deepEqual(normalizeWebcamSettings({ zoom: NaN, offsetX: Infinity, offsetY: '20' }), WEBCAM_DEFAULTS);
  assert.equal(normalizeWebcamSettings({faceSlim: 999, eyeSize: -999}).faceSlim,100);
  assert.equal(normalizeWebcamSettings({faceSlim: 999, eyeSize: -999}).eyeSize,-50);
  for (const aspect of [9/16, 3/4, 1]) for (const zoom of [1, 1.25, 3]) {
    const width = 400, height = width / aspect;
    for (const offsetX of [-50, 0, 50]) for (const offsetY of [-50, 0, 50]) {
      const crop = webcamFraming(1080, 1920, width, height, { zoom, offsetX, offsetY });
      assert.ok((width - crop.width) / 2 + Math.abs(crop.x) <= 1e-8);
      assert.ok((height - crop.height) / 2 + Math.abs(crop.y) <= 1e-8);
    }
  }
});

test('captured crop matches the mirrored preview, including horizontal direction and aspect', () => {
  const before = { document: globalThis.document, localStorage: globalThis.localStorage };
  const calls = [], canvases = [];
  globalThis.localStorage = { getItem: () => JSON.stringify({ zoom: 1.6, offsetX: 14, offsetY: -8 }) };
  globalThis.document = { createElement: () => {
    const canvas = { width: 0, height: 0, getContext: () => ({ translate() {}, scale() {}, rotate() {}, drawImage: (...args) => calls.push(args) }) };
    canvases.push(canvas); return canvas;
  } };
  try {
    const video = { videoWidth: 1920, videoHeight: 1080, parentElement: { clientWidth: 360, clientHeight: 640 } };
    const output = captureOrientedWebcam(video);
    assert.deepEqual([output.width, output.height], [1080, 1920]);
    const preview = webcamFraming(1080, 1920, 360, 640, { zoom: 1.6, offsetX: 14, offsetY: -8 });
    const [, x, y, width, height] = calls[1];
    assert.ok(Math.abs(width / 3 - preview.width) < 1e-8);
    assert.ok(Math.abs(height / 3 - preview.height) < 1e-8);
    assert.ok(Math.abs(x / 3 - ((360 - preview.width) / 2 + preview.x)) < 1e-8);
    assert.ok(Math.abs(y / 3 - ((640 - preview.height) / 2 + preview.y)) < 1e-8);
    assert.equal(canvases[0].width, 0, 'temporary raw frame is released');
  } finally { globalThis.document = before.document; globalThis.localStorage = before.localStorage; }
});

test('offline webcam settings save to disk, retain other tools and reload through the settings script', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'echo-webcam-'));
  try {
    const handler = createExhibitionSettingsHandler(directory);
    const response = () => ({ status: 0, body: '', writeHead(code) { this.status = code; }, end(text = '') { this.body = text; } });
    const post = async value => {
      const req = Readable.from([JSON.stringify(value)]); req.method = 'POST';
      req.headers = { origin: 'http://127.0.0.1:5180', host: '127.0.0.1:5180', 'content-type': 'application/json' };
      const res = response(); await handler(req, res, '/__echo/webcam'); return res;
    };
    const values = { zoom: 1.35, offsetX: 7, offsetY: -4, faceSlim: 62, eyeSize: 35 };
    assert.equal((await post(values)).status, 200);
    assert.deepEqual(JSON.parse(await readFile(join(directory, 'exhibition-settings.json'), 'utf8')).webcam, values);
    assert.equal((await post({ ...values, zoom: 99 })).status, 400);
    assert.equal((await post({ ...values, faceSlim: 101 })).status, 400);
    assert.equal((await post({ ...values, eyeSize: -51 })).status, 400);
    const res = response(); await handler({ method: 'GET' }, res, '/exhibition-settings.js');
    assert.ok(res.body.includes('"zoom":1.35'));
    assert.ok(res.body.includes('"faceSlim":62'));
    assert.ok(res.body.includes('"eyeSize":35'));
    assert.equal((await post({ zoom:1.35,offsetX:7,offsetY:-4 })).status,200, 'older framing-only tools remain compatible');
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('offline startup reads current project defaults without rebuilding and keeps PC overrides', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'echo-offline-defaults-'));
  try {
    await mkdir(join(directory, 'src/content'), { recursive: true });
    const defaults = { zoom: 1.66, offsetX: 44, offsetY: -18 };
    await writeFile(join(directory, 'src/content/webcam-defaults.json'), JSON.stringify(defaults));
    await writeFile(join(directory, 'src/content/filter-defaults.json'), JSON.stringify({ brightness: .94 }));
    await writeFile(join(directory, 'src/content/typography-defaults.json'), JSON.stringify({ coverScale: .9 }));
    const handler = createExhibitionSettingsHandler(directory);
    const load = async () => {
      const res = { writeHead() {}, end(body) { this.body = body; } };
      await handler({ method: 'GET' }, res, '/exhibition-settings.js');
      return JSON.parse(res.body.split('window.__ECHO_OFFLINE_SETTINGS__=')[1].slice(0, -1));
    };
    assert.deepEqual(await load(), { webcam: defaults, filters: { brightness: .94 }, typography: { coverScale: .9 } });
    await writeFile(join(directory, 'src/content/webcam-defaults.json'), JSON.stringify({ ...defaults, zoom: 2 }));
    assert.equal((await load()).webcam.zoom, 2);
    await writeFile(join(directory, 'exhibition-settings.json'), JSON.stringify({ webcam: { ...defaults, zoom: 1.4 } }));
    assert.equal((await load()).webcam.zoom, 1.4);
    assert.deepEqual((await load()).filters, { brightness: .94 });
  } finally { await rm(directory, { recursive: true, force: true }); }
});
