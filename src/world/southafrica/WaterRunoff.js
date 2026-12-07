import * as THREE from 'three';

// Water occupies the scene: gravity-fed jet, droplets, and terrain-conforming runoff.
export class WaterRunoff {
  constructor(group, ground) {
    this.group = new THREE.Group(); group.add(this.group);
    this.group.userData.ignoreNavigation = true;
    this.group.userData.ignoreCamera = true;
    this.parent = group; this.ground = ground;
    this.source = new THREE.Vector3(-.7, .85, 1.5);
    this.material = new THREE.MeshPhysicalMaterial({
      color: '#ffffff', metalness: 0, roughness: .055,
      transmission: .96, thickness: .045, ior: 1.333,
      attenuationColor: '#f4f4ed', attenuationDistance: 12,
      transparent: true, opacity: 1, depthWrite: false,
      clearcoat: 1, clearcoatRoughness: .035,
    });
    this.drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), this.material, 80);
    this.drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.drops.frustumCulled = false;
    this.group.add(this.drops); this.dummy = new THREE.Object3D();
    this.wetMaterial = new THREE.MeshStandardMaterial({ color: '#665947', roughness: .32, metalness: 0, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.wet = new THREE.Mesh(new THREE.BufferGeometry(), this.wetMaterial); this.group.add(this.wet);
    this.film = new THREE.Mesh(this.wet.geometry, this.material.clone());
    this.film.material.thickness = .012; this.film.material.roughness = .12;
    this.film.position.y = .006; this.group.add(this.film);
    this.rippleTime = { value: 0 };
    this.film.material.onBeforeCompile = shader => {
      shader.uniforms.runoffTime = this.rippleTime;
      shader.fragmentShader = 'uniform float runoffTime;\n' + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        float ripple = sin(vViewPosition.x * 42.0 + runoffTime * 8.0) * .018;
        float crossRipple = sin(vViewPosition.z * 34.0 - runoffTime * 6.0) * .012;
        normal = normalize(normal + vec3(ripple, crossRipple, 0.0));
      `);
    };
    this.setOutlet(this.source.z); this.reset();
  }
  setOutlet(front) {
    this.source.z = front;
    this.parent.updateWorldMatrix(true, true); this.ground.updateWorldMatrix(true, false);
    const vertices = [], indices = [], ray = new THREE.Raycaster();
    for (let i = 0; i <= 32; i++) {
      const f = i / 32, center = -.7 + Math.sin(f * 5) * .32;
      const width = (.13 + Math.sin(Math.PI * f) * .55) * (.85 + .15 * Math.sin(i * 2.3));
      for (const side of [-1, 1]) {
        const point = new THREE.Vector3(center + side * width, 0, front + .65 + f * 3.1);
        const world = this.parent.localToWorld(point.clone());
        ray.set(new THREE.Vector3(world.x, world.y + 20, world.z), new THREE.Vector3(0, -1, 0));
        const hit = ray.intersectObject(this.ground)[0];
        if (hit) point.copy(this.parent.worldToLocal(hit.point.clone()));
        vertices.push(point.x, point.y + .012, point.z);
      }
      if (i < 32) { const a = i * 2; indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    this.wet.geometry.dispose(); this.wet.geometry = new THREE.BufferGeometry();
    this.wet.geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    this.wet.geometry.setIndex(indices); this.wet.geometry.computeVertexNormals();
    this.wet.geometry.computeBoundingSphere();
    this.film.geometry = this.wet.geometry;
  }
  update(phase, elapsed, duration) {
    const pouring = phase === 'dry';
    const progress = THREE.MathUtils.clamp(elapsed / duration, 0, 1);
    const strength = pouring ? Math.min(1, elapsed / .35) * (1 - .8 * progress) : phase === 'loop' ? .2 * Math.max(0, 1 - elapsed / .8) : 0;
    const wetness = pouring ? Math.min(1, elapsed / 1.4) : phase === 'loop' ? Math.pow(1 - progress, 1.4) : 0;
    this.group.visible = strength > .001 || wetness > .001;
    this.wetMaterial.opacity = wetness * .42;
    this.rippleTime.value = elapsed;
    this.film.visible = wetness > .08;
    this.film.material.opacity = Math.min(1, wetness * 1.3);
    this.wet.geometry.setDrawRange(0, Math.max(0, Math.floor(32 * (pouring ? Math.min(1, elapsed / 1.8) : 1))) * 6);
    this.drops.visible = strength > .001;
    for (let i = 0; i < 80 && this.drops.visible; i++) {
      const age = (elapsed * 1.7 + i / 80) % 1;
      const fall = age * .48;
      const splash = i > 55;
      if (splash) {
        const angle = i * 2.4;
        this.dummy.position.set(this.source.x + Math.cos(angle) * age * .48, .02 + Math.sin(age * Math.PI) * .18, this.source.z + .8 + Math.sin(angle) * age * .48);
      } else {
        this.dummy.position.set(this.source.x + Math.sin(i * 5.7) * .025 * age, Math.max(.025, this.source.y - 4.9 * fall * fall), this.source.z + fall * 1.9);
      }
      const size = (.018 + (i % 4) * .004) * Math.sqrt(strength);
      this.dummy.scale.set(size, size * (splash ? 1 : 2.8), size);
      this.dummy.rotation.set(-.45, 0, 0); this.dummy.updateMatrix(); this.drops.setMatrixAt(i, this.dummy.matrix);
    }
    this.drops.instanceMatrix.needsUpdate = true;
  }
  reset() { this.group.visible = false; this.drops.visible = false; this.wetMaterial.opacity = 0; }
}
