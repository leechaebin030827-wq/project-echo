import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AdaptiveRenderScale, adaptiveRenderEnabled } from '../src/performance/AdaptiveRenderScale.js';
import { PhotoCardBatches } from '../src/ui/PhotoCardBatches.js';

test('offline automatic rendering adapts to sustained overload without changing explicit quality', () => {
  assert.equal(adaptiveRenderEnabled('', true), true);
  assert.equal(adaptiveRenderEnabled('', false), false);
  assert.equal(adaptiveRenderEnabled('?renderQuality=native', true), false);
  assert.equal(adaptiveRenderEnabled('?renderQuality=balanced', true), false);
  const changes = [], adaptive = new AdaptiveRenderScale({ enabled: true, onChange: scale => changes.push(scale) });
  adaptive.setPixelBudget(2160 * 3840);
  let now = 0;
  const frames = (count, milliseconds) => { for (let i = 0; i < count; i++) adaptive.sample(now += milliseconds); };
  frames(600, 1000 / 60);
  assert.equal(adaptive.scale, 1, 'healthy displays stay native');
  adaptive.sample(now += 2000);
  frames(10, 33);
  assert.equal(adaptive.scale, 1, 'one loading stall does not lower resolution');
  frames(300, 33);
  assert.equal(adaptive.scale, .65);
  assert.ok(changes.length <= 4, 'render targets are not resized every frame');
  frames(600, 1000 / 60);
  assert.equal(adaptive.scale, .65, 'recovery waits for a long stable window');
  frames(600, 1000 / 60);
  assert.ok(adaptive.scale > .65 && adaptive.scale < 1);
  adaptive.reset();
  adaptive.sample(now += 60000);
  assert.ok(adaptive.scale > .65, 'background tab suspension does not force a downgrade');
  adaptive.setPixelBudget(1080 * 1920);
  assert.equal(adaptive.scale, 1, 'small windows are not downscaled below 1080p');
});

test('settled photo copies batch by image while preserving transforms, selection and original resources', () => {
  const group = new THREE.Group(), batches = new PhotoCardBatches(group);
  const images = Array.from({ length: 20 }, () => ({ geometry: new THREE.PlaneGeometry(1, 2), material: new THREE.MeshBasicMaterial() }));
  const cards = images.flatMap((image, imageIndex) => Array.from({ length: 16 }, (_, i) => {
    const mesh = new THREE.Mesh(image.geometry, image.material);
    mesh.position.set(i, imageIndex * .01, -imageIndex); mesh.rotation.x = -Math.PI / 2;
    group.add(mesh); return { mesh, image, origin: null };
  }));
  const falling = { mesh: new THREE.Mesh(images[0].geometry, images[0].material), image: images[0], origin: new THREE.Vector3() };
  group.add(falling.mesh); cards.push(falling);
  batches.sync(cards);
  assert.equal(batches.batches.size, 20, '320 settled copies use 20 draw submissions');
  assert.equal(batches.pickables.length, 21);
  assert.equal(falling.mesh.visible, true);
  const matrix = new THREE.Matrix4();
  for (const record of batches.batches.values()) for (let i = 0; i < record.cards.length; i++) {
    record.mesh.getMatrixAt(i, matrix);
    assert.ok(matrix.elements.every((value, j) => Math.abs(value - record.cards[i].mesh.matrix.elements[j]) < 1e-6));
    assert.equal(batches.cardForHit({ object: record.mesh, instanceId: i }, cards), record.cards[i]);
  }
  assert.equal(batches.cardForHit({ object: falling.mesh }, cards), falling);
  falling.origin = null; batches.sync(cards);
  assert.equal(batches.batches.get(images[0]).cards.length, 17);
  let disposed = false; images[0].geometry.addEventListener('dispose', () => { disposed = true; });
  batches.dispose(); assert.equal(disposed, false, 'batch cleanup leaves shared photo resources alive');
  images.forEach(image => { image.geometry.dispose(); image.material.dispose(); });
});
