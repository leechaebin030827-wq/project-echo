import test from 'node:test';
import assert from 'node:assert/strict';
import { FILTER_DEFAULTS, FILTER_FIELDS, normalizeFilters, effectiveFilters, applyFilters } from '../src/visual/filters.js';

test('saved exhibition filter defaults remain valid and are preserved', () => {
  assert.equal(FILTER_FIELDS.length, Object.keys(FILTER_DEFAULTS).length);
  for (const [key,,min,max] of FILTER_FIELDS) assert.ok(FILTER_DEFAULTS[key] >= min && FILTER_DEFAULTS[key] <= max);
  assert.deepEqual(normalizeFilters(),FILTER_DEFAULTS);
});
test('filter imports accept only finite, known numbers within supported ranges', () => {
  const result=normalizeFilters({contrast:99,brightness:-2,sepia:'1',hue:Infinity,tintR:999,unknown:5});
  assert.equal(result.contrast,2); assert.equal(result.brightness,.5);
  assert.equal(result.sepia,FILTER_DEFAULTS.sepia); assert.equal(result.hue,FILTER_DEFAULTS.hue);
  assert.equal(result.tintR,255); assert.ok(!Object.hasOwn(result,'unknown'));
  assert.deepEqual(normalizeFilters(null),FILTER_DEFAULTS);
});
test('before/after disables every shared effect without overwriting edited values', () => {
  const settings={...FILTER_DEFAULTS,enabled:0,contrast:1.5,saturation:1.8,vignette:.5};
  const result=effectiveFilters(settings);
  for (const key of ['brightness','contrast','saturation']) assert.equal(result[key],1);
  for (const key of ['lightLift','tintStrength','vignette','filmGrain','stageScan','crtCurvature','crtScan','crtMask','crtGlow','crtRoll','crtGlass','blur']) assert.equal(result[key],0);
  assert.equal(settings.contrast,1.5); assert.equal(settings.vignette,.5);
});
test('filter application scopes all effective values to the selected preview or whole document', () => {
  const values=new Map();
  const root={style:{setProperty:(key,value)=>values.set(key,value)}};
  const result=applyFilters({...FILTER_DEFAULTS,contrast:1.25,enabled:0},root);
  assert.equal(result.contrast,1.25);
  assert.equal(values.get('--fx-contrast'),1);
  assert.equal(values.get('--fx-enabled'),0);
  assert.equal(values.size,FILTER_FIELDS.length);
});
