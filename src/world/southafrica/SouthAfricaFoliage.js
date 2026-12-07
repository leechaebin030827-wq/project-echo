import * as THREE from 'three';

// Average geometric normals across UV seams without changing the baked atlas UVs.
// The source kit has split vertices and a strong baked normal map on every leaf.
export function softenPlantNormals(geometry) {
  const position = geometry.getAttribute('position');
  const original = geometry.getAttribute('normal');
  const index = geometry.getIndex();
  const sums = new Map();
  const keys = Array.from({ length: position.count }, (_, i) =>
    `${Math.round(position.getX(i) * 1e6)},${Math.round(position.getY(i) * 1e6)},${Math.round(position.getZ(i) * 1e6)}`);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < index.count; i += 3) {
    const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    a.fromBufferAttribute(position, ids[0]); b.fromBufferAttribute(position, ids[1]);
    c.fromBufferAttribute(position, ids[2]);
    const face = b.sub(a).cross(c.sub(a));
    for (const id of ids) {
      if (!sums.has(keys[id])) sums.set(keys[id], new THREE.Vector3());
      sums.get(keys[id]).add(face);
    }
  }
  const normal = original ? original.clone() : new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
  for (let i = 0; i < position.count; i++) {
    const sum = sums.get(keys[i]);
    if (!sum || sum.lengthSq() < 1e-18) continue;
    a.copy(sum).normalize();
    // Preserve the facing of overlapping, double-sided leaf surfaces.
    if (original && a.dot(b.fromBufferAttribute(original, i)) < 0) a.negate();
    normal.setXYZ(i, a.x, a.y, a.z);
  }
  geometry.setAttribute('normal', normal);
  return geometry;
}

export function tuneFoliageMaterial(material, { straw = false } = {}) {
  material.side = THREE.DoubleSide;
  material.flatShading = false;
  material.metalness = 0;
  material.metalnessMap = null;
  material.roughness = .92;
  material.roughnessMap = null;
  material.normalScale?.setScalar(.12);
  // Leaf backs receive diffuse sky bounce. This follows scene illumination,
  // rather than giving vegetation a fixed emissive glow during the night.
  material.emissive?.set('#000000');
  material.emissiveIntensity = 0;
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      ${straw ? '' : `float leafLuma = dot(diffuseColor.rgb, vec3(.2126, .7152, .0722));
      diffuseColor.rgb = mix(vec3(leafLuma), diffuseColor.rgb, .78) * 1.28;`}
    `).replace('#include <lights_fragment_end>', `
      #include <lights_fragment_end>
      #if defined(RE_IndirectDiffuse)
        vec3 leafBounce = mix(irradiance, vec3(dot(irradiance, vec3(.2126, .7152, .0722))), .35);
        reflectedLight.indirectDiffuse += diffuseColor.rgb * leafBounce * ${straw ? '.48' : '.5'};
      #endif
    `);
  };
  material.customProgramCacheKey = () => `ct2-soft-foliage-v1-${straw}`;
  material.needsUpdate = true;
  return material;
}
