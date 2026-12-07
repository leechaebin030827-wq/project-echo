import * as THREE from 'three';
import { createMirrorWalker } from './MirrorWalker.js';

// A small local grid is only needed when the direct walk is obstructed.
export function mirrorWalkPath(navigation, start, destination) {
  if (navigation.canWalkBetween(start, destination)) return [start.clone(), destination.clone()];
  const step = 1.5, limit = 34, nodes = new Map();
  const key = (x, z) => `${x},${z}`;
  const point = (x, z) => {
    const px = x * step, pz = z * step, y = navigation.sampleHeight(px, pz);
    return y === null || !navigation.isClear(px, y, pz) ? null : new THREE.Vector3(px, y, pz);
  };
  const sx = Math.round(start.x / step), sz = Math.round(start.z / step);
  const origin = point(sx, sz);
  if (!origin || !navigation.canWalkBetween(start, origin)) return null;
  const first = { x: sx, z: sz, point: origin, g: 0, f: origin.distanceTo(destination), parent: null };
  const open = [first]; nodes.set(key(sx, sz), first);
  for (let count = 0; open.length && count < 2200; count++) {
    open.sort((a, b) => b.f - a.f); const current = open.pop(); current.closed = true;
    if (current.point.distanceTo(destination) < step * 2 && navigation.canWalkBetween(current.point, destination)) {
      const path = [destination.clone()];
      for (let node = current; node; node = node.parent) path.unshift(node.point.clone());
      path.unshift(start.clone());
      // Remove grid corners only when the whole straight segment is walkable.
      for (let i = 0; i < path.length - 2; i++) {
        let last = i + 1;
        for (let j = i + 2; j < path.length; j++) if (navigation.canWalkBetween(path[i], path[j])) last = j;
        if (last > i + 1) path.splice(i + 1, last - i - 1);
      }
      return path;
    }
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const x = current.x + dx, z = current.z + dz;
      if (Math.abs(x) > limit || Math.abs(z) > limit) continue;
      const existing = nodes.get(key(x, z)); if (existing?.closed) continue;
      const next = existing?.point ?? point(x, z);
      if (!next || !navigation.canWalkBetween(current.point, next)) continue;
      const g = current.g + current.point.distanceTo(next);
      if (existing && g >= existing.g) continue;
      const node = existing ?? { x, z, point: next };
      Object.assign(node, { g, f: g + next.distanceTo(destination), parent: current });
      if (!existing) { open.push(node); nodes.set(key(x, z), node); }
    }
  }
  return null;
}

export class MirrorVisitorJourney {
  constructor() { this.status = 'idle'; }
  start(entities, navigation, group) {
    this.release(); group.updateWorldMatrix(true, false);
    // The navigation index reserves a rotated frame's axis-aligned bounds.
    // Choose the nearest clear standing mark in front of that reserved area.
    let destination = null;
    for (const distance of [2.5, 3.5, 4.5, 5.5, 6.5]) {
      const candidate = group.localToWorld(new THREE.Vector3(0, 0, distance));
      const floor = navigation.sampleHeight(candidate.x, candidate.z);
      if (floor !== null && navigation.isClear(candidate.x, floor, candidate.z)) {
        candidate.y = floor; destination = candidate; break;
      }
    }
    if (!destination) return false;
    const template = entities.find(entity => entity.root.visible && entity.model && entity.animator?.actions);
    if (!template) return false;
    // Stage a short entrance beside the mirror, at ordinary walking speed.
    // No existing crowd member is accelerated or pulled across the site.
    for (const side of [-2, 2, -2.8, 2.8]) {
      const start = destination.clone().add(new THREE.Vector3(side, 0, 0)
        .applyQuaternion(group.getWorldQuaternion(new THREE.Quaternion())));
      const floor = navigation.sampleHeight(start.x, start.z);
      if (floor === null || !navigation.isClear(start.x, floor, start.z)) continue;
      start.y = floor;
      const path = mirrorWalkPath(navigation, start, destination);
      if (!path) continue;
      const walker = createMirrorWalker(template);
      walker.root.position.copy(start);
      const direction = destination.clone().sub(start);
      walker.root.rotation.y = Math.atan2(direction.x, direction.z);
      template.root.parent?.add(walker.root);
      this.entity = walker; this.navigation = navigation; this.group = group; this.path = path;
      this.speed = .78; this.elapsed = 0;
      this.estimatedDuration = path.slice(1).reduce((total, point, index) => total + point.distanceTo(path[index]), 0) / this.speed;
      walker.animator.setLocomotionSpeed(this.speed); walker.animator.play('walk');
      this.status = 'walking'; this.index = 1; this.visited = [path[0].clone()];
      return true;
    }
    return false;
  }
  update(delta) {
    const entity = this.entity;
    if (!entity) return false;
    entity.animator.update(delta, 0, true);
    if (this.status === 'standing') {
      this.updateStandingMotion(Math.max(0, Math.min(delta, .1)));
      return false;
    }
    if (!['walking', 'returning'].includes(this.status)) return false;
    this.elapsed += Math.max(0, delta);
    entity.setOpacity(this.status === 'returning' ? Math.min(1, entity.root.position.distanceTo(this.path.at(-1)) / .6) : Math.min(1, this.elapsed / .4));
    const destination = this.path[this.index];
    const direction = destination.clone().sub(entity.root.position).setY(0);
    const distance = direction.length(), travel = Math.min(distance, Math.max(0, delta) * this.speed);
    if (distance > .001) {
      const angle = Math.atan2(direction.x, direction.z), difference = Math.atan2(Math.sin(angle - entity.root.rotation.y), Math.cos(angle - entity.root.rotation.y));
      entity.root.rotation.y += difference * Math.min(1, delta * 5);
      entity.root.position.addScaledVector(direction, travel / distance);
      entity.root.position.y = this.navigation.sampleHeight(entity.root.position.x, entity.root.position.z) ?? destination.y;
    }
    if (distance > travel + .015) return false;
    entity.root.position.copy(destination); this.visited.push(destination.clone()); this.index++;
    if (this.index < this.path.length) return false;
    if (this.status === 'returning') { this.release(); return false; }
    const center = this.group.getWorldPosition(new THREE.Vector3());
    this.standingFromYaw = entity.root.rotation.y;
    const facing = Math.atan2(center.x - destination.x, center.z - destination.z);
    const turn = Math.atan2(Math.sin(facing - this.standingFromYaw), Math.cos(facing - this.standingFromYaw));
    this.holdStandingPose();
    this.standingTime = 0;
    this.standingYaw = this.standingFromYaw + turn;
    this.standingBones = new Map();
    entity.model.traverse(bone => {
      if (bone.isBone) this.standingBones.set(bone.name, { bone, rest: bone.quaternion.clone() });
    });
    this.standingRotation = new THREE.Quaternion(); this.standingEuler = new THREE.Euler();
    // Use the planted walk sample only as a base for a continuously animated pose.
    entity.animator.stop(); this.status = 'standing'; return true;
  }

  updateStandingMotion(delta) {
    const t = this.standingTime += delta;
    const blend = THREE.MathUtils.smootherstep(t, 0, .9);
    const breath = Math.sin(t * 1.55), weight = Math.sin(t * .63);
    const move = (name, x, y, z) => {
      const entry = this.standingBones.get(name);
      if (entry) entry.bone.quaternion.copy(entry.rest).multiply(this.standingRotation
        .setFromEuler(this.standingEuler.set(x * blend, y * blend, z * blend)));
    };
    // Keep the feet planted while the torso, arms and gaze respond to the mirror.
    move('Spine', .018 * breath, .025 * weight, .035 * weight);
    move('Spine01', .012 * breath, -.015 * weight, -.018 * weight);
    move('Neck', .025 * Math.sin(t * .81), .06 * Math.sin(t * .47), 0);
    move('Head', .035 * Math.sin(t * .81), .14 * Math.sin(t * .47), .018 * breath);
    move('LeftArm', .045 * Math.sin(t * .75), 0, -.65 - .025 * breath);
    move('RightArm', .06 * Math.sin(t * .67), 0, .65 + .03 * breath);
    move('LeftForeArm', -.13 * (1 - Math.cos(t * .54)), 0, 0);
    move('RightForeArm', -.09 * (1 - Math.cos(t * .61)), 0, 0);
    this.entity.root.rotation.y = THREE.MathUtils.lerp(this.standingFromYaw, this.standingYaw,
      THREE.MathUtils.smootherstep(t, 0, 1.5)) + .035 * weight * blend;
  }
  holdStandingPose() {
    const entity = this.entity, clip = entity.animator.actions?.walk?.getClip();
    const left = entity.root.getObjectByName('LeftFoot'), right = entity.root.getObjectByName('RightFoot');
    if (!clip || !left || !right) { entity.animator.hold('walk', 0); return; }
    let bestTime = 0, bestScore = Infinity;
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    // Find the planted part of this person's own walking cycle, rather than
    // freezing a crossing stride or playing an unsuitable arms-out idle clip.
    for (let i = 0; i < 24; i++) {
      const time = clip.duration * i / 24; entity.animator.hold('walk', time);
      entity.root.updateMatrixWorld(true);
      entity.root.worldToLocal(left.getWorldPosition(a)); entity.root.worldToLocal(right.getWorldPosition(b));
      const score = Math.abs(a.y - b.y) * 3 + Math.abs(a.z - b.z) + (a.y + b.y) * .5;
      if (score < bestScore) { bestScore = score; bestTime = time; }
    }
    entity.animator.hold('walk', bestTime);
  }
  returnHome() {
    if (!this.entity || this.status === 'returning') return;
    // Resume locomotion from the same base pose, without accumulating joint offsets.
    for (const { bone, rest } of this.standingBones?.values() ?? []) bone.quaternion.copy(rest);
    this.path = [this.entity.root.position.clone(), ...this.visited.slice().reverse()];
    this.index = 1; this.status = 'returning'; this.entity.animator.play('walk');
  }
  release() {
    this.entity?.dispose();
    this.standingBones = null;
    this.entity = null; this.status = 'idle';
  }
}
