import test from 'node:test';
import assert from 'node:assert/strict';
import { FIELDS, TYPOGRAPHY_DEFAULTS, normalizeSettings } from '../src/typography/settings.js';
import { captionCatalog, longestCaption, WORLDS, worldPreviewUrl } from '../src/typography/catalog.js';
import { createWorldRoute } from '../src/app/WorldRoute.js';
import { fitEntryWords } from '../src/typography/entryLayout.js';
import { WORLD_PRESENTATION } from '../src/content/WorldPresentation.js';

test('every editable typography default has a finite, bounded schema value', () => {
  assert.equal(FIELDS.length, Object.keys(TYPOGRAPHY_DEFAULTS).length);
  for (const [key, , min, max] of FIELDS) {
    assert.equal(typeof TYPOGRAPHY_DEFAULTS[key], 'number');
    assert.ok(TYPOGRAPHY_DEFAULTS[key] >= min && TYPOGRAPHY_DEFAULTS[key] <= max);
  }
  assert.deepEqual(normalizeSettings(), TYPOGRAPHY_DEFAULTS);
});

test('imported typography settings reject strings, nonfinite numbers and unknown properties', () => {
  const value = normalizeSettings({ captionKoSize: 9999, captionLocalSize: -4, captionGap: 'url(example)', entryScaleX: Infinity, unknown: 1 });
  assert.equal(value.captionKoSize, 180);
  assert.equal(value.captionLocalSize, 20);
  assert.equal(value.captionGap, TYPOGRAPHY_DEFAULTS.captionGap);
  assert.equal(value.entryScaleX, TYPOGRAPHY_DEFAULTS.entryScaleX);
  assert.ok(!Object.hasOwn(value, 'unknown'));
  assert.deepEqual(normalizeSettings(null), TYPOGRAPHY_DEFAULTS);
});

test('all five worlds expose real bilingual captions, and translations remain intact', () => {
  for (const [world] of WORLDS) {
    const items = captionCatalog(world);
    assert.ok(items.length > 6);
    assert.equal(new Set(items.map(item => item.id)).size, items.length);
    items.forEach(item => { assert.equal(typeof item.ko, 'string'); assert.equal(typeof item.local, 'string'); });
  }
  assert.match(captionCatalog('hamina')[0].local, /Pilven/);
  assert.match(captionCatalog('kobe')[0].local, /雲/);
  assert.ok(captionCatalog('kobe').some(item => item.label.includes('분할')));
  assert.equal(captionCatalog('nevada', 'intro').length, 13);
});

test('preview routes select each requested world and use balanced quality independently of exhibition defaults', () => {
  for (const [world] of WORLDS) {
    const url = new URL(worldPreviewUrl(world), 'http://localhost');
    const route = createWorldRoute(url.search, Math.random, true);
    assert.equal(url.searchParams.get('typographyBackground'), '1');
    assert.equal(url.searchParams.get('renderQuality'), 'balanced');
    if (world === 'lightcable') assert.equal(url.searchParams.get('lightCableQa'), '1');
    else assert.equal(route[0], world);
  }
});

test('shared big text fitting applies horizontal and vertical changes without compounding scale', () => {
  const previous = globalThis.getComputedStyle;
  const oldDocument = globalThis.document;
  globalThis.document = { documentElement: {} };
  globalThis.getComputedStyle = () => ({ getPropertyValue: key => key === '--entryScaleX' ? '.8' : '.6' });
  const text = { offsetWidth: 1000, offsetHeight: 1000, style: {} };
  const root = { querySelectorAll: () => [{ clientWidth: 1600, clientHeight: 730, querySelector: () => text }] };
  try {
    fitEntryWords(root);
    assert.equal(text.style.transform, 'scale(1.2800000000000002, 0.6)');
    fitEntryWords(root);
    assert.equal(text.style.transform, 'scale(1.2800000000000002, 0.6)');
  } finally { globalThis.getComputedStyle = previous; globalThis.document = oldDocument; }
});


test('all world entry titles use uppercase source text', () => {
  for (const world of Object.values(WORLD_PRESENTATION)) {
    for (const word of world.entryWords) assert.equal(word.text, word.text.toUpperCase());
  }
});

test('each world preview selects its longest actual Korean caption instead of shared transition copy', () => {
  const length = text => [...text.replace(/\r?\n/g, '')].length;
  for (const [world] of WORLDS) {
    const selected = longestCaption(world);
    assert.equal(selected.scope, 'world');
    for (const candidate of captionCatalog(world).filter(item => item.scope === 'world')) {
      assert.ok(length(selected.ko) >= length(candidate.ko));
    }
  }
  assert.equal(longestCaption('lightcable').label, '케이블 비밀 통로');
  assert.ok(!captionCatalog('kobe').some(item => item.ko.includes('만들겠다고, 2026년')));
});
