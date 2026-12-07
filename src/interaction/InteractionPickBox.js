import * as THREE from 'three';

// CPU-only boxes. No rendered mesh, triangle traversal, BVH or per-frame rebuild.
// Call after the object's world matrices are current and before removing markers.
export function objectPickBox(object, padding = 0) {
  const matrixWorld = object.matrixWorld.clone(), inverseWorld = matrixWorld.clone().invert();
  const bounds = new THREE.Box3().makeEmpty(), relative = new THREE.Matrix4();
  const part = new THREE.Box3();
  object.traverse(mesh => {
    if (!mesh.isMesh || !mesh.geometry) return;
    const source = mesh.isInstancedMesh ? mesh : mesh.geometry;
    if (!source.boundingBox) source.computeBoundingBox();
    relative.multiplyMatrices(inverseWorld, mesh.matrixWorld);
    bounds.union(part.copy(source.boundingBox).applyMatrix4(relative));
  });
  bounds.expandByScalar(padding);
  return { bounds, matrixWorld, inverseWorld };
}

export function worldPickBox(bounds, padding = 0) {
  return { bounds: bounds.clone().expandByScalar(padding),
    matrixWorld: new THREE.Matrix4(), inverseWorld: new THREE.Matrix4() };
}

export function useObjectPickBox(region, object, padding = 0) {
  region.pickBox = objectPickBox(object, padding);
  region.pickBounds = region.pickBox.bounds.clone().applyMatrix4(region.pickBox.matrixWorld);
  return region;
}
