import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRandomWorldRoute, createWorldRoute, WORLD_IDS, MAIN_WORLD_IDS, INTERLUDE_WORLD_IDS } from '../src/app/WorldRoute.js';

function assertAlternating(route) {
  assert.deepEqual([...route].sort(), [...WORLD_IDS].sort());
  assert.equal(route[4], 'southafrica');
  route.forEach((id, i) => assert.ok((i % 2 ? INTERLUDE_WORLD_IDS : MAIN_WORLD_IDS).includes(id)));
}

test('every default exhibition route alternates main world and interlude with all five visited once', () => {
  for (let i = 0; i < 100; i++) assertAlternating(createWorldRoute());
  assertAlternating(createWorldRoute('?worldOrder=nevada,lightcable,hamina,kobe,southafrica', () => 0, false));
});

test('all four routes keep South Africa last and shuffle the other pairs', () => {
  const orders = new Set(), starts = new Set(), seconds = new Set();
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
    const draws = [a / 2, b / 2];
    const route = createRandomWorldRoute(() => draws.shift());
    assertAlternating(route); orders.add(route.join(',')); starts.add(route[0]); seconds.add(route[1]);
  }
  assert.equal(orders.size, 4);
  assert.deepEqual([...starts].sort(), ['hamina', 'nevada']);
  assert.deepEqual([...seconds].sort(), [...INTERLUDE_WORLD_IDS].sort());
  assert.deepEqual(createWorldRoute('?worldOrder=random', () => 0, true), createRandomWorldRoute(() => 0));
});

test('developer order override remains available; invalid overrides fall back to the shuffled exhibition route', () => {
  assert.deepEqual(createWorldRoute('?worldOrder=hamina,lightcable,nevada,kobe,southafrica', () => 0, true),
    ['hamina', 'lightcable', 'nevada', 'kobe', 'southafrica']);
  for (const order of ['lightcable,hamina,nevada,kobe,southafrica', 'lightcable,lightcable,nevada,kobe,southafrica']) {
    assert.deepEqual(createWorldRoute('?worldOrder=' + order, () => 0, true), createRandomWorldRoute(() => 0));
  }
});
