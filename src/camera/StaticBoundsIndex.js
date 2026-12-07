import * as THREE from 'three';

// Static AABB hierarchy; small queries only visit nearby branches. Leaf bounds
// remain the same objects as the old linear scan, preserving collision results.
export class StaticBoundsIndex {
  constructor(boxes, leafSize = 8) {
    const build = (items) => {
      const bounds = new THREE.Box3();
      for (const box of items) bounds.union(box);
      if (items.length <= leafSize) return { bounds, items };
      const size = bounds.getSize(new THREE.Vector3());
      const axis = size.x >= size.z ? 'x' : 'z';
      items.sort((a,b) => (a.min[axis]+a.max[axis])-(b.min[axis]+b.max[axis]));
      const middle = items.length >> 1;
      return { bounds, left:build(items.slice(0,middle)), right:build(items.slice(middle)) };
    };
    this.root = boxes.length ? build([...boxes]) : null;
    this.result = [];
    this.visited = 0;
  }

  query(minX,minY,minZ,maxX,maxY,maxZ) {
    this.result.length=0;
    this.visited=0;
    const visit = (node) => {
      if (!node) return;
      this.visited++;
      const b=node.bounds;
      if (b.max.x<minX || b.min.x>maxX || b.max.y<minY || b.min.y>maxY
        || b.max.z<minZ || b.min.z>maxZ) return;
      if (node.items) { for (const box of node.items) this.result.push(box); }
      else { visit(node.left); visit(node.right); }
    };
    visit(this.root);
    return this.result;
  }
}
