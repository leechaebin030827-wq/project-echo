import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// This is the locally authored reference, not a successful Meshy generation.
// One API creation was rejected by Meshy's free-plan restriction (zero credits).
export const PARKING_FLEET_ASSET = '/models/southafrica/parking_cars.local.glb';
export const PARKING_CAR_CENTRES = [-52.7, -50.1, -47.5, -44.9];

export function createParkingFleet(model) {
  const fleet = new THREE.Group(); fleet.name = 'CT2ParkedCars';
  fleet.userData.assetSource = 'local-authored';
  fleet.userData.ignoreNavigation = true;
  const bounds = new THREE.Box3().setFromObject(model);
  const center = bounds.getCenter(new THREE.Vector3());
  // The reference uses 2.6m bay spacing and four distinct vehicle bodies.
  // Retain real metre dimensions instead of scaling against the visitor mesh.
  model.position.sub(new THREE.Vector3(center.x, bounds.min.y, center.z));
  fleet.add(model); fleet.rotation.y = Math.PI;
  fleet.position.set(-48.8, .075, 28.8);
  model.traverse(object => {
    if (!object.isMesh) return;
    object.castShadow = false; object.receiveShadow = true;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (material.isMeshStandardMaterial) {
        material.metalness = Math.min(material.metalness, .45);
        material.roughness = Math.max(material.roughness, .38);
      }
    }
  });
  return fleet;
}

function addContactShadows(root) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 12, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(0,0,0,.34)'); gradient.addColorStop(.55, 'rgba(0,0,0,.22)'); gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, 128, 128);
  const material = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false });
  const shadows = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.1, 4.7), material, 4);
  shadows.name = 'CT2ParkedCarContactShadows'; shadows.userData.ignoreNavigation = true; shadows.userData.ignoreCamera = true;
  const transform = new THREE.Object3D();
  PARKING_CAR_CENTRES.forEach((x, i) => {
    transform.position.set(x, .073, 28.8); transform.rotation.x = -Math.PI / 2; transform.updateMatrix();
    shadows.setMatrixAt(i, transform.matrix);
  });
  shadows.computeBoundingBox(); shadows.computeBoundingSphere(); root.add(shadows);
}

export async function addSouthAfricaParking(root) {
  try {
    const gltf = await new GLTFLoader().loadAsync(PARKING_FLEET_ASSET);
    const fleet = createParkingFleet(gltf.scene); root.add(fleet); addContactShadows(root);
    return fleet;
  } catch (error) { console.warn('[CT2 parking] vehicle asset unavailable', error); return null; }
}
