import * as THREE from 'three';

// These industrial GLBs omit metallicFactor (glTF defaults to 1). Their
// photographed diffuse atlases are not bare metal and there is no environment
// reflection map, so fully metallic walls otherwise lose their diffuse light.
export function tuneIndustrialMaterial(material, { facade = false } = {}) {
  if (!material?.isMeshStandardMaterial) return;
  if (!material.metalnessMap && material.metalness >= .95) material.metalness = facade ? .08 : .2;
  if (facade) material.roughness = .76;
  else if (material.roughness > .9) material.roughness = .82;
  material.needsUpdate = true;
}

// Warm visible fixtures and separate, soft point-light proxies wash the real
// facade geometry. Nothing is painted emissive onto the building itself.
export function createFacadeLighting(parent, bounds, {
  axis = 'z', count = 4, color = '#ffd9a0', intensity = 160,
  distance = 28, height = 5.2, name = 'FacilityFacadeLighting', surface = null,
} = {}) {
  const root = new THREE.Group(); root.name = name;
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const along = axis === 'x' ? 'z' : 'x';
  const y = Math.min(bounds.max.y - .8, bounds.min.y + height);
  const body = new THREE.MeshStandardMaterial({ color: '#374046', metalness: .3, roughness: .62 });
  const emitter = new THREE.MeshStandardMaterial({ color: '#fff5db', emissive: color,
    emissiveIntensity: 5.5, roughness: .35, metalness: 0, toneMapped: false });
  const housingGeometry = new THREE.BoxGeometry(axis === 'x' ? .32 : 1.65, .32, axis === 'x' ? 1.65 : .32);
  const coreGeometry = new THREE.BoxGeometry(axis === 'x' ? .12 : 1.4, .13, axis === 'x' ? 1.4 : .12);
  const lights = [];
  const ray = new THREE.Raycaster();
  const direction = new THREE.Vector3(); direction[axis] = -1;
  surface?.updateWorldMatrix(true, true);
  for (let i = 0; i < count; i++) {
    const position = center.clone();
    position[along] += ((i + .5) / count - .5) * size[along] * .86;
    position[axis] = bounds.max[axis] + .2; position.y = y;
    if (surface) {
      const origin = position.clone(); origin[axis] = bounds.max[axis] + 2;
      ray.set(origin, direction);
      const hit = ray.intersectObject(surface, true)[0];
      // A complex industrial footprint may have gaps. Skip unsupported mounts
      // instead of suspending a lamp on the outer bounding-box plane.
      if (!hit) continue;
      position.copy(hit.point); position[axis] += .2;
    }
    const housing = new THREE.Mesh(housingGeometry, body); housing.position.copy(position); root.add(housing);
    const core = new THREE.Mesh(coreGeometry, emitter); core.position.copy(position);
    core.position[axis] += .2; core.position.y -= .08; root.add(core);
    const light = new THREE.PointLight(color, intensity, distance, 2);
    light.name = `${name}-${i + 1}`; light.position.copy(position);
    light.position[axis] += 3.2; light.position.y += .25;
    root.add(light); lights.push(light);
  }
  parent.add(root);
  return { root, lights, emitter };
}
