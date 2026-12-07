import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mirrorWalkPath, MirrorVisitorJourney } from '../src/interaction/MirrorVisitorJourney.js';
import { LandscapeMirror, MIRROR_APERTURE } from '../src/world/southafrica/LandscapeMirror.js';
import { updateMirrorProjection, mirrorVisibleRegion } from '../src/world/southafrica/MirrorProjection.js';
import { CinematicCameraController } from '../src/camera/CinematicCameraController.js';
import { EXPERIENCE_STATES } from '../src/config.js';

const flatNavigation = {
  sampleHeight: () => 0, isClear: () => true, canWalkBetween: () => true,
};
function entity(position = [0, 0, 0]) {
  const root = new THREE.Group(); root.position.fromArray(position);
  const model = new THREE.Group(); root.add(model);
  const faceMap = new THREE.Texture();
  const face = new THREE.Mesh(new THREE.BoxGeometry(.3, .4, .2), new THREE.MeshStandardMaterial({ name: 'FACE', map: faceMap }));
  model.add(face);
  new THREE.Scene().add(root);
  return { id: 'SA01', root, model, focused: false, ambientPose: 'ritual', animator: {
    actions: Object.fromEntries(['idle', 'walk', 'dance'].map(name => [name, { getClip: () => new THREE.AnimationClip(name, 1, []) }])),
    locomotionSpeed: .6, setLocomotionSpeed(speed) { this.locomotionSpeed = speed; },
    play(name) { this.playing = name; }, hold(name) { this.playing = `hold:${name}`; }, stop() { this.playing = null; },
  } };
}

test('hover and held pointers cannot slow the shared ECHO orbit', () => {
  for (const hover of [null, { name: 'Data Center' }, { name: 'SOUTH AFRICA' }]) {
    const camera = new THREE.PerspectiveCamera(52, 9 / 16, .1, 1000);
    const controller = new CinematicCameraController(camera, {}, { echoOrbitSpeed: .2 });
    controller.state = EXPERIENCE_STATES.ECHO_ORBIT; controller.hoverTarget = hover;
    controller.hoverZoom = 1; controller.pointerHeld = true; controller.angle = 0;
    controller.applyOrbitPose = () => {};
    controller.update(.5);
    assert.ok(Math.abs(controller.angle - .1) < 1e-9);
  }
});

test('mirror walk takes a clear route around an obstacle instead of crossing it', () => {
  const navigation = {
    sampleHeight: (x, z) => Math.abs(x) > 20 || Math.abs(z) > 20 ? null : 0,
    isClear: (x, y, z) => !(x > -1 && x < 1 && z > -3 && z < 3),
    canWalkBetween(a, b) {
      for (let i = 0; i <= 80; i++) {
        const p = a.clone().lerp(b, i / 80);
        if (this.sampleHeight(p.x, p.z) === null || !this.isClear(p.x, 0, p.z)) return false;
      }
      return true;
    },
  };
  const path = mirrorWalkPath(navigation, new THREE.Vector3(-6, 0, 0), new THREE.Vector3(6, 0, 0));
  assert.ok(path.length > 2); assert.ok(path.some(p => Math.abs(p.z) >= 3));
  for (let i = 1; i < path.length; i++) assert.ok(navigation.canWalkBetween(path[i - 1], path[i]));
});

test('a new visitor appears beside the mirror and walks normally while the crowd stays unchanged', () => {
  const source = entity(), group = new THREE.Group(); group.position.set(0, 0, 6);
  const journey = new MirrorVisitorJourney();
  assert.equal(journey.start([source], flatNavigation, group), true);
  const walker = journey.entity, start = walker.root.position.clone();
  assert.notEqual(walker, source); assert.equal(walker.root.parent, source.root.parent);
  assert.equal(source.ambientPose, 'ritual'); assert.equal(source.animator.locomotionSpeed, .6);
  assert.deepEqual(source.root.position.toArray(), [0, 0, 0]); assert.equal(journey.speed, .78);
  assert.equal(walker.model.children[0].material.opacity, 0);
  journey.update(.5); assert.ok(walker.root.position.distanceTo(start) > .3 && walker.root.position.distanceTo(start) < .5);
  let arrivals = 0;
  for (let i = 0; i < 100; i++) if (journey.update(.05)) arrivals++;
  assert.equal(arrivals, 1); assert.equal(journey.status, 'standing');
  assert.ok(Math.abs(walker.root.position.z - 8.5) < .001);
  const arrivedPosition = walker.root.position.clone(), arrivedYaw = walker.root.rotation.y;
  for (let i = 0; i < 30; i++) journey.update(.05);
  assert.ok(Math.abs(walker.root.rotation.y - arrivedYaw) > .01, 'visitor keeps shifting weight after arrival');
  assert.ok(walker.root.position.distanceTo(arrivedPosition) < 1e-9, 'feet remain planted');
  journey.returnHome(); assert.equal(journey.status, 'returning');
  for (let i = 0; i < 100; i++) journey.update(.05);
  assert.equal(journey.status, 'idle'); assert.equal(walker.root.parent, null);
  assert.deepEqual(source.root.position.toArray(), [0, 0, 0]);
  assert.equal(source.ambientPose, 'ritual'); assert.equal(source.animator.locomotionSpeed, .6);
});

test('the mirror visitor breathes, looks around and relaxes both arms without moving the feet', () => {
  const source = entity(), group = new THREE.Group(); group.position.z = 6;
  for (const name of ['Spine', 'Spine01', 'Head', 'Neck', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm']) {
    const bone = new THREE.Bone(); bone.name = name; source.model.add(bone);
  }
  const journey = new MirrorVisitorJourney();
  assert.equal(journey.start([source], flatNavigation, group), true);
  for (let i = 0; i < 100 && journey.status !== 'standing'; i++) journey.update(.05);
  const walker = journey.entity, feet = walker.root.position.clone();
  for (let i = 0; i < 30; i++) journey.update(.05);
  const head = walker.model.getObjectByName('Head'), pose = head.quaternion.clone();
  assert.ok(walker.model.getObjectByName('LeftArm').rotation.z < -.6);
  assert.ok(walker.model.getObjectByName('RightArm').rotation.z > .6);
  for (let i = 0; i < 30; i++) journey.update(.05);
  assert.ok(head.quaternion.angleTo(pose) > .01, 'gaze continues changing');
  assert.ok(walker.root.position.distanceTo(feet) < 1e-9);
  assert.equal(source.model.getObjectByName('Head').quaternion.angleTo(new THREE.Quaternion()), 0);
  const mirror = new LandscapeMirror(group); mirror.showCharacter(walker); mirror.update(.05);
  const mirroredHead = mirror.bones.find(([bone]) => bone.name === 'Head')[1];
  assert.ok(mirroredHead.quaternion.angleTo(head.quaternion) < 1e-7, 'reflection follows the live pose');
  mirror.dispose(); journey.release();
});

test('changing worlds restores a visitor immediately and rejects an unreachable mirror', () => {
  const visitor = entity(), journey = new MirrorVisitorJourney(), group = new THREE.Group();
  assert.equal(journey.start([visitor], { ...flatNavigation, isClear: () => false }, group), false);
  assert.equal(visitor.scriptedMotion, undefined);
  group.position.z = 8; assert.equal(journey.start([visitor], flatNavigation, group), true);
  journey.update(1); journey.release();
  assert.deepEqual(visitor.root.position.toArray(), [0, 0, 0]); assert.equal(visitor.focused, false);
});

test('another-place character retains the actual visitor face without disposing source assets', () => {
  const visitor = entity(), sourceFace = visitor.model.children[0];
  let geometryDisposed = false, textureDisposed = false;
  sourceFace.geometry.addEventListener('dispose', () => { geometryDisposed = true; });
  sourceFace.material.map.addEventListener('dispose', () => { textureDisposed = true; });
  const mirror = new LandscapeMirror(new THREE.Group()); mirror.showCharacter(visitor);
  const remoteFace = mirror.actor.children[0].children[0];
  assert.equal(remoteFace.material.map, sourceFace.material.map);
  assert.notEqual(remoteFace.material, sourceFace.material);
  assert.equal(remoteFace.geometry, sourceFace.geometry);
  mirror.update(.05); assert.equal(mirror.surface.material.map, mirror.target.texture);
  mirror.clearCharacter(); assert.equal(mirror.active, true);
  assert.equal(mirror.surface.material, mirror.portalMaterial);
  assert.equal(geometryDisposed, false); assert.equal(textureDisposed, false);
  mirror.dispose(); assert.equal(geometryDisposed, false); assert.equal(textureDisposed, false);
});

test('mirror render restores the main renderer state even if rendering throws', () => {
  const mirror = new LandscapeMirror(new THREE.Group()); mirror.showCharacter(entity());
  const originalTarget = {}, viewport = new THREE.Vector4(1, 2, 3, 4), scissor = new THREE.Vector4(5, 6, 7, 8);
  const renderer = { target: originalTarget, autoClear: false, toneMapping: THREE.ACESFilmicToneMapping, xr: { enabled: true },
    getRenderTarget() { return this.target; }, setRenderTarget(value) { this.target = value; },
    getViewport(result) { return result.copy(viewport); }, setViewport(value) { this.viewport = value; },
    getScissor(result) { return result.copy(scissor); }, setScissor(value) { this.scissor = value; },
    getScissorTest() { return true; }, setScissorTest(value) { this.scissorTest = value; },
    render() { throw new Error('test render failure'); },
  };
  assert.throws(() => mirror.render(renderer), /test render failure/);
  assert.equal(renderer.target, originalTarget); assert.equal(renderer.autoClear, false);
  assert.equal(renderer.toneMapping, THREE.ACESFilmicToneMapping); assert.equal(renderer.xr.enabled, true);
  assert.deepEqual(renderer.viewport, viewport); assert.deepEqual(renderer.scissor, scissor); assert.equal(renderer.scissorTest, true);
  mirror.dispose();
});

test('physical aperture corners stay registered for translated, rotated and scaled viewers', () => {
  const group = new THREE.Group(); group.position.set(-24, .05, 24); group.rotation.y = .8; group.scale.setScalar(1.25);
  group.updateMatrixWorld(true);
  const viewer = new THREE.PerspectiveCamera(), remote = new THREE.PerspectiveCamera();
  for (const eye of [new THREE.Vector3(0, 4, 18), new THREE.Vector3(-5, 6, 12), new THREE.Vector3(4, 2, 20)]) {
    viewer.position.copy(group.localToWorld(eye.clone())); viewer.updateMatrixWorld(true);
    assert.equal(updateMirrorProjection(remote, viewer, group, MIRROR_APERTURE), true);
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      const point = new THREE.Vector3(x * MIRROR_APERTURE.width / 2,
        MIRROR_APERTURE.centerY + y * MIRROR_APERTURE.height / 2, 0).project(remote);
      assert.ok(Math.abs(point.x - x) < 1e-10); assert.ok(Math.abs(point.y - y) < 1e-10);
    }
  }
});

test('near vegetation and distant cliffs have distinct view-dependent parallax', () => {
  const group = new THREE.Group(), viewer = new THREE.PerspectiveCamera(), remote = new THREE.PerspectiveCamera();
  viewer.position.set(0, 3, 16); viewer.updateMatrixWorld(true);
  updateMirrorProjection(remote, viewer, group, MIRROR_APERTURE);
  const near = new THREE.Vector3(0, 2, -4), far = new THREE.Vector3(0, 2, -80);
  const before = [near.clone().project(remote).x, far.clone().project(remote).x];
  viewer.position.x = 3; viewer.updateMatrixWorld(true); updateMirrorProjection(remote, viewer, group, MIRROR_APERTURE);
  const after = [near.clone().project(remote).x, far.clone().project(remote).x];
  assert.ok(Math.abs(after[0] - before[0]) > .01);
  assert.ok(Math.abs(after[1] - before[1]) > .01);
  assert.ok(Math.abs((after[0] - before[0]) - (after[1] - before[1])) > .1);
  viewer.position.z = -2; viewer.updateMatrixWorld(true);
  assert.equal(updateMirrorProjection(remote, viewer, group, MIRROR_APERTURE), false);
});

test('a short local entrance arrives promptly without accelerating or moving its source visitor', () => {
  const visitor = entity([0, 0, 0]), group = new THREE.Group(); group.position.z = 19;
  const journey = new MirrorVisitorJourney(); assert.equal(journey.start([visitor], flatNavigation, group), true);
  assert.deepEqual(visitor.root.position.toArray(), [0, 0, 0]);
  assert.ok(journey.estimatedDuration < 3);
  assert.equal(journey.speed, .78);
  for (let i = 0; i < 140; i++) journey.update(.05);
  assert.equal(journey.status, 'standing'); journey.release();
});

test('Cape vegetation uses the original indexed GLB part bounds and retains borrowed resources', () => {
  const siteAssets = new THREE.Group();
  const source = new THREE.Mesh(new THREE.BoxGeometry(100, 100, 100), new THREE.MeshStandardMaterial({ map: new THREE.Texture() }));
  source.name = 'CT2PlantAloe'; source.geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2, 1));
  const bounds = source.geometry.boundingBox.clone(); siteAssets.add(source);
  let disposed = false; source.geometry.addEventListener('dispose', () => { disposed = true; });
  const mirror = new LandscapeMirror(new THREE.Group(), { siteAssets });
  const plants = mirror.scene.getObjectByName('CapeMirrorGLB-Aloe');
  assert.equal(plants.geometry, source.geometry); assert.equal(plants.material.map, source.material.map);
  assert.deepEqual(source.geometry.boundingBox, bounds);
  const matrix = new THREE.Matrix4(); plants.getMatrixAt(0, matrix);
  assert.ok(matrix.elements.every(Number.isFinite));
  mirror.dispose(); assert.equal(disposed, false);
});

test('the Cape view is live before any visitor arrives and remains live after they leave', () => {
  const mirror = new LandscapeMirror(new THREE.Group());
  assert.equal(mirror.active, true); assert.equal(mirror.actor, undefined);
  assert.equal(mirror.surface.material.map, mirror.target.texture);
  mirror.update(.1); assert.ok(mirror.renderAge > 0);
  mirror.clearCharacter(); assert.equal(mirror.active, true);
  assert.equal(mirror.surface.material.map, mirror.target.texture);
  mirror.dispose(); assert.equal(mirror.active, false);
});

test('the mirror portrait leaves room around the person and keeps its distance', () => {
  const group = new THREE.Group(), mirror = new LandscapeMirror(group), source = entity([0, 0, 5.5]);
  source.height = 2.2; mirror.showCharacter(source);
  const viewer = new THREE.PerspectiveCamera(52, 9 / 16, .1, 500), pose = mirror.getPortraitPose(viewer);
  viewer.position.copy(pose.position); viewer.lookAt(pose.target); viewer.zoom = pose.zoom;
  viewer.updateProjectionMatrix(); viewer.updateMatrixWorld(true);
  const region = mirrorVisibleRegion(viewer, group, MIRROR_APERTURE);
  assert.ok(pose.zoom <= 2.2); assert.ok(region.vSize > .3); assert.ok(region.uSize > .2);
  assert.ok(pose.position.z - MIRROR_APERTURE.frontZ >= 6.8);
  const remote = new THREE.PerspectiveCamera();
  assert.equal(updateMirrorProjection(remote, viewer, group, region), true);
  const face = mirror.actor.position.clone().add(new THREE.Vector3(0, 2.2 * .85, 0)).project(remote);
  assert.ok(Math.abs(face.x) < .05 && Math.abs(face.y) < .05, 'face stays at the lens centre');
  mirror.dispose();
});
