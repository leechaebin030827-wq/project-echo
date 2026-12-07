import * as THREE from 'three';
import { StaticBoundsIndex } from './StaticBoundsIndex.js';

const TAU = Math.PI * 2;
const wrap = (angle) => THREE.MathUtils.euclideanModulo(angle, TAU);

// Conservative static geometry bounds are built once per world, never per frame.
// Keep instances separate: a forest's combined box would hide its empty paths.
export function collectCameraObstacles(world) {
  const boxes = [];
  const excluded = new Set();
  world.echo?.traverse((object) => excluded.add(object));
  for (const root of world.walkableRoots ?? []) root.traverse((object) => excluded.add(object));
  const matrix = new THREE.Matrix4();
  const size = new THREE.Vector3();
  world.root.updateWorldMatrix(true, true);
  world.root.traverse((object) => {
    if (!object.isMesh || object.isSkinnedMesh || excluded.has(object)) return;
    for (let parent = object; parent && parent !== world.root; parent = parent.parent) {
      if (!parent.visible || /_Click$/i.test(parent.name) || parent.userData.ignoreCamera) return;
    }
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    if (!materials.some((material) => material?.visible !== false
      && material?.colorWrite !== false && !(material?.transparent && material.opacity < 0.5))) return;
    // Hamina's Forest material is a sloping terrain patch beneath the trees.
    // Its enclosing box covers ECHO even though the actual surface is below it.
    if (['Main_Base', 'Outer'].includes(object.parent?.name)
      && materials.every((material) => ['Forest', 'Land'].includes(material?.name))) return;
    if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
    const add = (transform) => {
      const box = object.geometry.boundingBox.clone().applyMatrix4(transform);
      box.getSize(size);
      if (box.isEmpty() || size.y < 0.45 || box.max.y < world.echoBox.min.y + 0.3) return;
      // Broad terrain/ocean shells are not solid buildings.
      if (size.x > world.size.x * 0.8 && size.z > world.size.z * 0.8) return;
      box.name = object.name;
      boxes.push(box);
    };
    if (object.isInstancedMesh) {
      for (let index = 0; index < object.count; index += 1) {
        object.getMatrixAt(index, matrix);
        matrix.premultiply(object.matrixWorld);
        add(matrix);
      }
    } else add(object.matrixWorld);
  });
  return boxes;
}

export class CameraVisibility {
  constructor(boxes = []) {
    this.boxes = boxes;
    this.index = new StaticBoundsIndex(boxes);
    this.orbitPlans = new Map();
    this.ray = new THREE.Ray();
    this.direction = new THREE.Vector3();
    this.hit = new THREE.Vector3();
    this.expanded = new THREE.Box3();
  }

  clear(from, to, padding = 0) {
    const length = from.distanceTo(to);
    if (length < 0.001) return true;
    this.ray.set(from, this.direction.subVectors(to, from).divideScalar(length));
    const minX = Math.min(from.x, to.x) - padding, maxX = Math.max(from.x, to.x) + padding;
    const minY = Math.min(from.y, to.y) - padding, maxY = Math.max(from.y, to.y) + padding;
    const minZ = Math.min(from.z, to.z) - padding, maxZ = Math.max(from.z, to.z) + padding;
    for (const box of this.index.query(minX,minY,minZ,maxX,maxY,maxZ)) {
      if (box.max.x < minX || box.min.x > maxX || box.max.y < minY || box.min.y > maxY
        || box.max.z < minZ || box.min.z > maxZ) continue;
      this.expanded.copy(box).expandByScalar(padding);
      if (this.expanded.containsPoint(from)) { this.lastBlock = box.name; return false; }
      if (this.ray.intersectBox(this.expanded, this.hit)
        && from.distanceToSquared(this.hit) < (length - 0.05) ** 2) { this.lastBlock = box.name; return false; }
    }
    return true;
  }

  // Reserve a clear view of the body, not just a single ray to its centre.
  planOrbit(center, size, radius, height, samples = 360) {
    const key = [center.x,center.y,center.z,size.x,size.y,size.z,radius,height,samples].join(',');
    if (!this.orbitPlans.has(key)) {
      const arc = this.computeOrbit(center,size,radius,height,samples);
      this.orbitPlans.set(key, { arc, safeFraction:this.safeFraction, blockers:this.blockers });
    }
    const result = this.orbitPlans.get(key);
    this.safeFraction = result.safeFraction;
    this.blockers = result.blockers;
    return result.arc;
  }

  computeOrbit(center, size, radius, height, samples = 360) {
    const position = new THREE.Vector3();
    const target = new THREE.Vector3();
    this.blockers = {};
    const safe = Array.from({ length: samples }, (_, index) => {
      const angle = index * TAU / samples;
      position.set(center.x + Math.cos(angle) * radius, height,
        center.z + Math.sin(angle) * radius);
      this.clearCamera(position);
      if (position.y > height + 0.001) return false;
      for (const side of [-0.38, 0, 0.38]) {
        target.copy(center);
        target.x += -Math.sin(angle) * Math.max(size.x, size.z) * side;
        target.z += Math.cos(angle) * Math.max(size.x, size.z) * side;
        target.y -= size.y * 0.18;
        if (!this.clear(position, target, 0.4)) {
          this.blockers[this.lastBlock] = (this.blockers[this.lastBlock] ?? 0) + 1;
          return false;
        }
      }
      return true;
    });
    this.safeFraction = safe.filter(Boolean).length / samples;
    if (safe.every(Boolean)) return null;
    let bestStart = 0;
    let bestLength = 0;
    let start = 0;
    let length = 0;
    for (let index = 0; index < samples * 2; index += 1) {
      if (safe[index % samples]) {
        if (!length) start = index;
        length += 1;
        if (length > bestLength) { bestStart = start; bestLength = length; }
      } else length = 0;
    }
    if (bestLength < 4) return undefined;
    const margin = Math.min(4, bestLength * 0.15);
    return {
      center: wrap((bestStart + (bestLength - 1) / 2) * TAU / samples),
      half: Math.max(0.001, ((bestLength - 1) / 2 - margin) * TAU / samples),
    };
  }

  // Ease up before reaching a wall and down after it. Interior clearance is
  // exact; the outer apron removes abrupt camera jumps at box boundaries.
  clearCamera(position, destinationBounds = null) {
    let y = position.y;
    for (const box of this.index.query(position.x-3,-Infinity,position.z-3,
      position.x+3,Infinity,position.z+3)) {
      if (destinationBounds?.intersectsBox(box)) continue;
      if (position.x < box.min.x - 3 || position.x > box.max.x + 3
        || position.z < box.min.z - 3 || position.z > box.max.z + 3) continue;
      const dx = Math.max(box.min.x - position.x, 0, position.x - box.max.x);
      const dz = Math.max(box.min.z - position.z, 0, position.z - box.max.z);
      const distance = Math.hypot(dx, dz);
      if (distance > 3 || position.y < box.min.y - 1) continue;
      const influence = 1 - THREE.MathUtils.smootherstep(distance, 0.65, 3);
      y = Math.max(y, position.y + Math.max(0, box.max.y + 0.8 - position.y) * influence);
    }
    position.y = y;
  }
}

export function nearestOrbitAngle(angle, arc) {
  if (!arc) return angle;
  const offset = Math.atan2(Math.sin(angle - arc.center), Math.cos(angle - arc.center));
  return arc.center + THREE.MathUtils.clamp(offset, -arc.half, arc.half);
}
