import test from 'node:test';
import assert from 'node:assert/strict';
import { IdleCoverReturn } from '../src/app/IdleCoverReturn.js';
import { AUDIO_MIX } from '../src/intro/config.js';

function fixture(t, options = {}) {
  const state = { time: 0, cover: false, busy: false, returns: 0, errors: [] };
  const target = new EventTarget();
  const idle = new IdleCoverReturn({ target, now: () => state.time,
    isAtCover: () => state.cover, canReturn: () => !state.busy,
    onIdle: async stillIdle => { if (stillIdle()) state.returns++; },
    onError: error => state.errors.push(error), ...options });
  t.after(() => idle.dispose());
  const event = (type, x = 0, y = 0) => target.dispatchEvent(Object.assign(new Event(type), { clientX: x, clientY: y }));
  return { idle, state, event };
}

test('narration two ducks the music while world music keeps its configured gain', () => {
  assert.equal(AUDIO_MIX.defaultBgm, 1);
  assert.equal(AUDIO_MIX.narration2Bgm, 0.2);
  assert.equal(AUDIO_MIX.worldBgm, 1);
});

test('70 seconds of inactivity returns once, while an untouched cover never reloads', async t => {
  const { idle, state } = fixture(t);
  state.time = 69999; await idle.check(); assert.equal(state.returns, 0);
  state.time = 70000; await idle.check(); assert.equal(state.returns, 1);
  await idle.check(); assert.equal(state.returns, 1);
  state.cover = true;
  for (let i = 0; i < 5; i++) { state.time += 70000; await idle.check(); }
  assert.equal(state.returns, 1);
  state.cover = false; state.time += 69999; await idle.check(); assert.equal(state.returns, 1);
  state.time++; await idle.check(); assert.equal(state.returns, 2);
});

test('real pointer movement and other input reset the countdown; stationary pointer events do not', async t => {
  const { idle, state, event } = fixture(t);
  state.time = 30000; event('pointermove', 10, 20);
  state.time = 50000; event('pointermove', 10, 20);
  state.time = 99999; await idle.check(); assert.equal(state.returns, 0);
  state.time = 100000; await idle.check(); assert.equal(state.returns, 1);
  for (const type of ['pointerdown', 'wheel', 'keydown']) {
    state.time += 69000; event(type);
    state.time += 69999; await idle.check(); assert.equal(state.returns, 1);
  }
});

test('busy capture/transition delays navigation without losing the expired countdown', async t => {
  const { idle, state } = fixture(t);
  state.busy = true; state.time = 70000; await idle.check(); assert.equal(state.returns, 0);
  state.busy = false; await idle.check(); assert.equal(state.returns, 1);
});

test('pending saves cannot overlap, and resumed input cancels navigation after a save', async t => {
  let finish, attempts = 0;
  const saving = new Promise(resolve => { finish = resolve; });
  const { idle, state, event } = fixture(t, { onIdle: async stillIdle => {
    attempts++; await saving; if (stillIdle()) state.returns++;
  } });
  state.time = 70000; const pending = idle.check();
  await idle.check(); assert.equal(attempts, 1);
  state.time = 71000; event('pointermove', 40, 50);
  finish(); await pending; assert.equal(state.returns, 0);
  state.time = 141000; await idle.check(); assert.equal(state.returns, 1);
});

test('failed saves keep the page and retry after a delay; disposal removes input/timer work', async t => {
  let attempts = 0;
  const { idle, state } = fixture(t, { onIdle: async () => { attempts++; throw new Error('save failed'); } });
  state.time = 70000; await idle.check(); assert.equal(state.errors.length, 1);
  state.time = 74999; await idle.check(); assert.equal(attempts, 1);
  state.time = 75000; await idle.check(); assert.equal(attempts, 2);
  idle.dispose(); state.time = 100000; await idle.check(); assert.equal(attempts, 2);
});
