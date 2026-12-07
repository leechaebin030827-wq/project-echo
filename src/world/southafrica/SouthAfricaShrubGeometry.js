import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Fine branching and curved leaflets give scrub an open, irregular silhouette.
// Coordinates fit a unit box centered at the origin for both kit and verge use.
export function createDryShrubGeometry() {
  const parts = [];
  let seed = 51971;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const branchColor = new THREE.Color('#92794e');
  const leafBase = new THREE.Color('#879255'), leafTip = new THREE.Color('#c4bb7b');
  function colored(geometry, color) {
    const values = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let i = 0; i < values.length; i += 3) color.toArray(values, i);
    geometry.setAttribute('color', new THREE.BufferAttribute(values, 3));
    // All parts share only position, normal and color attributes.
    geometry.deleteAttribute('uv');
    parts.push(geometry.toNonIndexed()); geometry.dispose();
  }
  for (let stem = 0; stem < 15; stem++) {
    const angle = stem * 2.399963, spread = .28 + random() * .49;
    const start = new THREE.Vector3(Math.cos(angle) * .11, -.98, Math.sin(angle) * .11);
    const end = new THREE.Vector3(Math.cos(angle) * spread, .18 + random() * .57, Math.sin(angle) * spread);
    const middle = start.clone().lerp(end, .52); middle.y += .2;
    const curve = new THREE.CatmullRomCurve3([start, middle, end]);
    const stemGeometry = new THREE.TubeGeometry(curve, 7, .004 + random() * .003, 5, false);
    const stemPositions = stemGeometry.getAttribute('position');
    for (let ring = 0; ring <= 7; ring++) {
      const center = curve.getPointAt(ring / 7);
      for (let side = 0; side <= 5; side++) {
        const i = ring * 6 + side;
        const p = new THREE.Vector3().fromBufferAttribute(stemPositions, i)
          .sub(center).multiplyScalar(1 - ring / 7 * .85).add(center);
        stemPositions.setXYZ(i, p.x, p.y, p.z);
      }
    }
    stemGeometry.computeVertexNormals();
    colored(stemGeometry, branchColor);
    for (let tier = 0; tier < 18; tier++) {
      const t = .16 + tier * .044 + random() * .025;
      const point = curve.getPoint(t);
      const yaw = angle + tier * 2.399963;
      for (const side of [-1, 1]) {
        const direction = new THREE.Vector3(Math.cos(yaw) * side, .45 + random() * .35, Math.sin(yaw) * side).normalize();
        const across = new THREE.Vector3(-direction.z, 0, direction.x).normalize();
        const length = (.07 + random() * .08) * (1 - t * .35);
        const width = length * (.16 + random() * .07);
        const vertices = [], colors = [];
        for (let segment = 0; segment < 4; segment++) {
          const u = segment / 4;
          const center = point.clone().addScaledVector(direction, u * length);
          center.y += Math.sin(u * Math.PI) * length * .12;
          const color = leafBase.clone().lerp(leafTip, u * .6 + random() * .22);
          for (const edge of [-1, 1]) {
            const p = center.clone().addScaledVector(across, Math.sin(u * Math.PI) * width * edge);
            vertices.push(p.x, p.y, p.z); color.toArray(colors, colors.length);
          }
        }
        const tip = point.clone().addScaledVector(direction, length);
        vertices.push(tip.x, tip.y, tip.z); leafTip.toArray(colors, colors.length);
        const leaf = new THREE.BufferGeometry();
        leaf.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
        leaf.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        leaf.setIndex([0, 2, 3, 2, 4, 3, 3, 4, 5, 4, 6, 5, 5, 6, 7, 6, 8, 7]);
        leaf.computeVertexNormals();
        parts.push(leaf.toNonIndexed()); leaf.dispose();
      }
    }
  }
  const geometry = mergeGeometries(parts);
  parts.forEach(part => part.dispose());
  geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  return geometry;
}
