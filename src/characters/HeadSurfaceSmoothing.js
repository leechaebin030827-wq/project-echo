import * as THREE from 'three';

const keyOf = (position, vertex) => [0, 1, 2]
  .map((component) => Math.round(position.getComponent(vertex, component) * 1e5))
  .join(':');

// FACE and body are separate glTF primitives. Smooth their shared boundary
// together so independently averaged normals do not reveal triangular patches.
export function joinFaceBoundaryNormals(face, bodies) {
  const positions = face.geometry.getAttribute('position');
  const normals = face.geometry.getAttribute('normal');
  if (!positions || !normals) return 0;
  const seam = new Map();
  for (let i = 0; i < positions.count; i += 1) {
    const key = keyOf(positions, i);
    if (!seam.has(key)) seam.set(key, { face: [], body: [], normal: new THREE.Vector3() });
    seam.get(key).face.push(i);
  }
  for (const body of bodies) {
    if (!body.matrix.equals(face.matrix)) continue;
    const p = body.geometry.getAttribute('position');
    const n = body.geometry.getAttribute('normal');
    if (!p || !n) continue;
    for (let i = 0; i < p.count; i += 1) {
      const entry = seam.get(keyOf(p, i));
      if (entry) entry.body.push({ normal: n, index: i });
    }
  }
  let joined = 0;
  for (const entry of seam.values()) {
    if (!entry.body.length) continue;
    entry.normal.fromBufferAttribute(normals, entry.face[0]);
    const bodyNormal = new THREE.Vector3();
    for (const item of entry.body) bodyNormal.add(new THREE.Vector3().fromBufferAttribute(item.normal, item.index));
    entry.normal.add(bodyNormal.normalize()).normalize();
    const { x, y, z } = entry.normal;
    for (const index of entry.face) normals.setXYZ(index, x, y, z);
    for (const item of entry.body) {
      item.normal.setXYZ(item.index, x, y, z);
      item.normal.needsUpdate = true;
    }
    joined += 1;
  }
  normals.needsUpdate = true;
  return joined;
}

export function smoothCharacterHeadNormals(mesh) {
  if (!mesh.isSkinnedMesh) return false;
  const headIndices = new Set();
  mesh.skeleton.bones.forEach((bone, index) => {
    if (/^head$/i.test(bone.name)) headIndices.add(index);
  });
  if (!headIndices.size) return false;

  const geometry = mesh.geometry;
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const skinIndex = geometry.getAttribute('skinIndex');
  const skinWeight = geometry.getAttribute('skinWeight');
  if (!position || !normal || !skinIndex || !skinWeight) return false;

  const headWeights = new Float32Array(position.count);
  let headVertexCount = 0;
  for (let vertex = 0; vertex < position.count; vertex += 1) {
    for (let component = 0; component < 4; component += 1) {
      if (headIndices.has(skinIndex.getComponent(vertex, component))) {
        headWeights[vertex] += skinWeight.getComponent(vertex, component);
      }
    }
    if (headWeights[vertex] > 0.25) headVertexCount += 1;
  }
  if (!headVertexCount) return false;

  const smooth = new Map();
  const index = geometry.index;
  const count = index?.count ?? position.count;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const faceNormal = new THREE.Vector3();
  for (let offset = 0; offset < count; offset += 3) {
    const ia = index ? index.getX(offset) : offset;
    const ib = index ? index.getX(offset + 1) : offset + 1;
    const ic = index ? index.getX(offset + 2) : offset + 2;
    if (Math.max(headWeights[ia], headWeights[ib], headWeights[ic]) < 0.25) continue;
    a.fromBufferAttribute(position, ia);
    b.fromBufferAttribute(position, ib);
    c.fromBufferAttribute(position, ic);
    faceNormal.subVectors(b, a).cross(c.sub(a));
    if (faceNormal.lengthSq() < 1e-16) continue;
    for (const vertex of [ia, ib, ic]) {
      if (headWeights[vertex] < 0.25) continue;
      const key = keyOf(position, vertex);
      if (!smooth.has(key)) smooth.set(key, new THREE.Vector3());
      smooth.get(key).add(faceNormal);
    }
  }

  const values = new Float32Array(position.count * 3);
  const authored = new THREE.Vector3();
  for (let vertex = 0; vertex < position.count; vertex += 1) {
    authored.fromBufferAttribute(normal, vertex);
    const shared = smooth.get(keyOf(position, vertex));
    if (shared && headWeights[vertex] > 0.25) {
      const blend = THREE.MathUtils.smoothstep(headWeights[vertex], 0.25, 0.75);
      authored.lerp(shared.clone().normalize(), blend).normalize();
    }
    authored.toArray(values, vertex * 3);
  }
  geometry.setAttribute('normal', new THREE.BufferAttribute(values, 3));
  return true;
}
