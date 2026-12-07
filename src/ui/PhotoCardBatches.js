import * as THREE from 'three';

// Keep each authored card mesh as the camera/snapshot target, but submit settled
// copies of the same photo in one draw call. Falling cards stay individually animated.
export class PhotoCardBatches {
  constructor(group) { this.group = group; this.batches = new Map(); this.pickables = []; this.cardByMesh = new Map(); }

  sync(cards) {
    const byImage = new Map();
    this.cardByMesh = new Map(cards.map(card => [card.mesh, card]));
    this.pickables = [];
    for (const card of cards) {
      if (card.origin) { this.pickables.push(card.mesh); continue; }
      const list = byImage.get(card.image) ?? [];
      list.push(card); byImage.set(card.image, list);
    }
    for (const [image, record] of this.batches) {
      if (byImage.has(image)) continue;
      record.mesh.removeFromParent(); record.mesh.dispose(); this.batches.delete(image);
    }
    for (const [image, settled] of byImage) {
      let record = this.batches.get(image);
      if (!record || record.cards.length !== settled.length) {
        record?.mesh.removeFromParent(); record?.mesh.dispose();
        const mesh = new THREE.InstancedMesh(image.geometry, image.material, settled.length);
        mesh.name = 'SettledPhotoCopies';
        record = { mesh, cards: settled }; this.batches.set(image, record); this.group.add(mesh);
      } else record.cards = settled;
      for (let i = 0; i < settled.length; i++) {
        const mesh = settled[i].mesh;
        mesh.updateMatrix(); record.mesh.setMatrixAt(i, mesh.matrix); mesh.visible = false;
      }
      record.mesh.instanceMatrix.needsUpdate = true;
      record.mesh.computeBoundingBox(); record.mesh.computeBoundingSphere();
      this.pickables.push(record.mesh);
    }
  }

  cardForHit(hit, cards) {
    if (!hit) return null;
    if (hit.object.isInstancedMesh) {
      for (const record of this.batches.values()) if (record.mesh === hit.object) return record.cards[hit.instanceId] ?? null;
      return null;
    }
    return this.cardByMesh.get(hit.object) ?? null;
  }

  dispose() {
    for (const { mesh } of this.batches.values()) { mesh.removeFromParent(); mesh.dispose(); }
    this.batches.clear(); this.cardByMesh.clear(); this.pickables = [];
  }
}
