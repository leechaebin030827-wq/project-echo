import test from 'node:test';
import assert from 'node:assert/strict';
import { ToposState } from '../src/world/southafrica/ToposState.js';
import * as THREE from 'three';
import { SouthAfricaTopos, createCoolingCluster } from '../src/world/southafrica/SouthAfricaTopos.js';
import { objectPickBox } from '../src/interaction/InteractionPickBox.js';
import { toposPhaseDuration, toposPhraseDuration } from '../src/content/SouthAfricaTopos.js';

const advance = (state, seconds) => { for (let i = 0; i < seconds * 100; i++) state.update(.01); };
test('cooling trio shares render resources and all three units remain pickable after placement', () => {
  const source = new THREE.Group();
  const original = new THREE.Mesh(new THREE.BoxGeometry(2, 4, 2), new THREE.MeshStandardMaterial());
  original.position.y = 2; source.add(original);
  const cluster = createCoolingCluster(source, 2, 2);
  assert.equal(cluster.children.length, 1);
  assert.equal(cluster.children[0].count, 3);
  assert.equal(cluster.children[0].geometry, original.geometry);
  assert.equal(cluster.children[0].material, original.material);
  cluster.position.set(34, .05, 0); cluster.rotation.y = .7; cluster.scale.setScalar(1.7);
  cluster.updateMatrixWorld(true);
  const pick = objectPickBox(cluster);
  const renderBounds = new THREE.Box3().setFromObject(cluster);
  const clickBounds = pick.bounds.clone().applyMatrix4(pick.matrixWorld);
  assert.ok(clickBounds.expandByScalar(1e-5).containsBox(renderBounds), 'cached box includes the two side units');
  for (const x of [-2.12, 0, 2.12]) assert.ok(pick.bounds.containsPoint(new THREE.Vector3(x, 2, x === 0 ? 0 : -1.2)));
});
test('one opening click plays every wind and water phase without further input', () => {
  for (const [id, phases] of [['wind', ['ready', 'gust']], ['water', ['ready', 'dry', 'loop']]]) {
    const state = new ToposState(); state.open(id);
    for (const phase of phases) {
      assert.equal(state.phase, phase);
      const elapsed = state.elapsed;
      assert.equal(state.act(), false); assert.equal(state.turn(135), false);
      assert.equal(state.elapsed, elapsed, 'clicks and dragging cannot skip content');
      advance(state, toposPhaseDuration(id, phase) + .02);
    }
    assert.equal(state.phase, 'completed'); assert.ok(state.completed.has(id));
    assert.equal(state.act(), false);
    if (id === 'wind') assert.equal(state.angle, 135);
    state.open(id); assert.equal(state.phase, 'ready');
  }
});
test('mirror waits for arrival and preserves portrait, other and linked narration', () => {
  const state = new ToposState(); state.open('mirror'); state.setPhase('approach'); advance(state, 60);
  assert.equal(state.phase, 'approach'); assert.equal(state.act(), false);
  state.setPhase('portrait');
  for (const phase of ['portrait', 'other', 'linked']) {
    assert.equal(state.phase, phase);
    advance(state, toposPhaseDuration('mirror', phase) + .02);
  }
  assert.equal(state.phase, 'completed');
});
test('exiting any reveal prevents stale completion and starts the next object cleanly', () => {
  for (const id of ['wind', 'water', 'mirror']) {
    const state = new ToposState(); state.open(id);
    if (id === 'wind') state.turn(135); else state.act();
    state.cancel(); advance(state, 30);
    assert.equal(state.phase, 'idle'); assert.equal(state.completed.size, 0);
    state.open('water'); assert.equal(state.elapsed, 0); assert.equal(state.phase, 'ready');
  }
});

test('procedural installations stay outside the NPC paths and share bounded draw calls', () => {
  const previous = globalThis.document;
  const context = new Proxy({ createRadialGradient: () => ({ addColorStop() {} }) }, { get: (target, key) => target[key] ?? (() => {}) });
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => context }) };
  try {
    const root = new THREE.Group();
    const dataCenter = new THREE.Mesh(new THREE.BoxGeometry(100, 20, 96)); dataCenter.position.set(0, 10, -82); root.add(dataCenter);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(500, 500)); ground.rotation.x = -Math.PI / 2; root.add(ground);
    const world = { root, dataCenter, ground }; const topos = new SouthAfricaTopos(world);
    assert.equal(topos.regions.length, 4);
    for (const { group, shell, region } of Object.values(topos.items)) {
      assert.ok(Math.hypot(group.position.x, group.position.z) > 24, 'clear of the 14m NPC route');
      assert.ok(group.position.y >= 0 && group.position.y < .1, 'grounded');
      assert.ok(shell.children.length < 18, 'static detail batched by material');
      assert.ok(region.bounds.containsPoint(region.center));
      assert.ok(Number.isFinite(region.radius));
      assert.ok(Math.abs(Math.hypot(group.position.x, group.position.z) - 34) < .001, 'same circular radius');
    }
    assert.ok(topos.items.flag.group.position.z > 33, 'flag stands opposite the building across ECHO');
    assert.ok(topos.items.wind.group.position.x < -33 && topos.items.water.group.position.x > 33, 'objects distributed on both sides');
    assert.ok(topos.items.water.region.size.y > 5.7, 'cooling apparatus enlarged');
    const state = new ToposState(); state.open('water'); state.setPhase('dry'); state.elapsed = 1; topos.state = state;
    topos.update(.016, new THREE.PerspectiveCamera());
    assert.equal(topos.runoff.drops.visible, true);
    assert.ok(topos.runoff.wetMaterial.opacity > 0);
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < topos.runoff.drops.count; i++) { topos.runoff.drops.getMatrixAt(i, matrix); assert.ok(matrix.elements.every(Number.isFinite)); }
    state.setPhase('loop'); state.elapsed = 5; topos.update(.016, new THREE.PerspectiveCamera());
    assert.equal(topos.runoff.drops.visible, false);
    assert.ok(topos.runoff.wetMaterial.opacity < .3);
    topos.reset(); assert.equal(topos.runoff.group.visible, false); assert.equal(topos.dust.visible, false);
  } finally { globalThis.document = previous; }
});

test('flag uses the existing caption flow on entry and replay without a control panel', () => {
  const state = new ToposState(); state.open('flag');
  assert.equal(state.phase, 'location'); assert.equal(state.act(), false);
  advance(state, 16.1); assert.equal(state.phase, 'completed');
  state.open('flag'); assert.equal(state.phase, 'location');
  state.cancel(); assert.equal(state.phase, 'idle');
});


test('shortened captions stay visible for their full shared reading duration', async () => {
  const { TOPOS_COPY, toposPhaseDuration, toposPhraseAt } = await import('../src/content/SouthAfricaTopos.js');
  for (const [id, copy] of Object.entries(TOPOS_COPY)) {
    for (const phase of ['gust', 'dry', 'loop', 'portrait', 'linked', 'location']) {
      if (!copy[phase]) continue;
      let elapsed = 0;
      for (const [index, phrase] of copy[phase].entries()) {
        assert.deepEqual(toposPhraseAt(id, phase, elapsed + .001), phrase);
        elapsed += toposPhraseDuration(id, phase, index);
        assert.deepEqual(toposPhraseAt(id, phase, elapsed - .001), phrase);
      }
      const state = new ToposState(); state.open(id); state.setPhase(phase);
      state.elapsed = toposPhaseDuration(id, phase) - .02;
      state.update(.01); assert.equal(state.phase, phase, 'last caption must not be cut short');
      state.update(.02); assert.notEqual(state.phase, phase, 'no old fixed-duration wait remains');
    }
  }
});


test('completed topos interaction requests the existing camera return once', async () => {
  const previous = globalThis.window;
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  try {
    const { SouthAfricaToposExperience } = await import('../src/interaction/SouthAfricaToposExperience.js');
    const { EXPERIENCE_STATES } = await import('../src/config.js');
    let returns = 0;
    const world = { topos: { hasFace: false, reset() {} } };
    const app = { world, currentWorld: 'southafrica', worldRenderingEnabled: true,
      cameraController: { state: EXPERIENCE_STATES.INTERACTIVE_OBJECT_FOCUS },
      stage: { dataset: {}, classList: { remove() {} } }, caption: { clearOverride() {} },
      returnFromInteractiveObject() { returns++; experience.cancel(); } };
    const experience = new SouthAfricaToposExperience(app);
    experience.active = { world }; experience.state.open('flag'); experience.state.elapsed = 99;
    experience.update(.016); experience.update(.016);
    assert.equal(returns, 1); assert.equal(experience.active, null);
    experience.dispose();
  } finally { globalThis.window = previous; }
});

test('mirror camera moves continuously across both sides, with a restrained dolly and no hold', async () => {
  const previous = globalThis.window;
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  try {
    const { SouthAfricaToposExperience } = await import('../src/interaction/SouthAfricaToposExperience.js');
    const group = new THREE.Group();
    const camera = new THREE.PerspectiveCamera(52, 9 / 16, .1, 500);
    camera.position.set(-7, 4, 15);
    const target = new THREE.Vector3(0, 2, 0);
    let poses = 0;
    const app = { camera, cameraController: { target, interactiveFilm: {} },
      world: {}, stage: { dataset: {} } };
    const experience = new SouthAfricaToposExperience(app);
    experience.active = { region: { toposId: 'mirror' }, world: { topos: {
      items: { mirror: { group } }, mirror: {
        getPortraitPose() { poses++; return { position: new THREE.Vector3(0, 2, 7), target: new THREE.Vector3(0, 2, -4), zoom: 2.2 }; },
      },
    } } };
    experience.portraitShot = { elapsed: 0, fromPosition: null };
    const frames = [];
    for (let frame = 0; frame < 600; frame++) {
      experience.applyCamera(.05);
      frames.push({ position: camera.position.clone(), zoom: camera.zoom });
    }
    assert.equal(poses, 1, 'head animation does not shake the camera endpoints');
    assert.equal(app.cameraController.interactiveFilm, null);
    assert.ok(frames[119].zoom > 2.1 && frames[119].zoom <= 2.2);
    assert.ok(frames[239].zoom < 1.01, 'returns to a wide framing');
    assert.ok(frames.some(frame => frame.position.x > 1), 'travels to the right');
    assert.ok(frames.some(frame => frame.position.x < -1), 'travels to the left');
    for (let i = 1; i < frames.length; i++) {
      const travel = frames[i].position.distanceTo(frames[i - 1].position);
      assert.ok(travel > .00001, `no camera freeze at ${i * .05}s`);
      assert.ok(travel < .4, 'no position jump');
      assert.ok(frames[i].position.z >= 6.5, 'keeps a comfortable distance from the mirror');
      assert.ok(Math.abs(1 / frames[i].zoom - 1 / frames[i - 1].zoom) < .03, 'no field-of-view jump');
    }
    experience.active = null; experience.dispose();
  } finally { globalThis.window = previous; }
});
