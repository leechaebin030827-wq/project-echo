import * as THREE from 'three';

// Generalized off-axis projection through the physical aperture. The virtual
// camera has no independent animation: every ray follows the real viewer.
export function updateMirrorProjection(camera, viewer, group, aperture) {
  group.updateWorldMatrix(true, false);
  const eye = group.worldToLocal(viewer.getWorldPosition(new THREE.Vector3()));
  eye.z -= aperture.frontZ;
  if (eye.z <= .03) return false;
  const near = eye.z + .01, ratio = near / eye.z;
  camera.position.copy(eye); camera.quaternion.identity(); camera.scale.setScalar(1);
  camera.near = near; camera.far = near + 450;
  camera.projectionMatrix.makePerspective(
    ((aperture.centerX ?? 0) - aperture.width / 2 - eye.x) * ratio, ((aperture.centerX ?? 0) + aperture.width / 2 - eye.x) * ratio,
    (aperture.centerY + aperture.height / 2 - eye.y) * ratio,
    (aperture.centerY - aperture.height / 2 - eye.y) * ratio,
    camera.near, camera.far, THREE.WebGLCoordinateSystem,
  );
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  camera.updateMatrixWorld(true);
  return true;
}

// Render only the portion of glass seen by the main lens. During a face zoom
// this gives the face the full target resolution instead of magnifying a few pixels.
export function mirrorVisibleRegion(viewer, group, aperture) {
  group.updateWorldMatrix(true, false); viewer.updateMatrixWorld(true);
  const eye = group.worldToLocal(viewer.getWorldPosition(new THREE.Vector3()));
  const points = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) {
    const ray = group.worldToLocal(new THREE.Vector3(x, y, .5).unproject(viewer)).sub(eye);
    if (ray.z >= -.000001) return { ...aperture, centerX: 0, u: 0, v: 0, uSize: 1, vSize: 1 };
    points.push(eye.clone().addScaledVector(ray, (aperture.frontZ - eye.z) / ray.z));
  }
  const minX = Math.max(-aperture.width / 2, Math.min(...points.map(p => p.x)));
  const maxX = Math.min(aperture.width / 2, Math.max(...points.map(p => p.x)));
  const minY = Math.max(aperture.centerY - aperture.height / 2, Math.min(...points.map(p => p.y)));
  const maxY = Math.min(aperture.centerY + aperture.height / 2, Math.max(...points.map(p => p.y)));
  if (maxX <= minX || maxY <= minY) return null;
  return { ...aperture, centerX: (minX + maxX) / 2, centerY: (minY + maxY) / 2,
    width: maxX - minX, height: maxY - minY,
    u: (minX + aperture.width / 2) / aperture.width,
    v: (minY - aperture.centerY + aperture.height / 2) / aperture.height,
    uSize: (maxX - minX) / aperture.width, vSize: (maxY - minY) / aperture.height };
}
