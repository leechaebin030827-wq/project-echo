import * as THREE from 'three';

// World-space billboards, depth-tested against the scene, with forward scattering.
// One draw; no screen overlay, extra scene render, or per-frame particle allocation.
export class SouthAfricaDust {
  constructor(world) {
    this.world = world;
    const count = 180, geometry = new THREE.PlaneGeometry(1, 1);
    const seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) seeds[i] = i;
    geometry.setAttribute('dustSeed', new THREE.InstancedBufferAttribute(seeds, 1));
    this.uniforms = { time: { value: 0 }, sunDirection: { value: new THREE.Vector3(1, 1, 0).normalize() },
      daylight: { value: 1 }, lamps: { value: Array.from({ length: 8 }, () => new THREE.Vector3()) },
      lampPower: { value: new Float32Array(8) } };
    const material = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: true,
      uniforms: this.uniforms, side: THREE.DoubleSide,
      vertexShader: `
        attribute float dustSeed;
        uniform float time;
        varying vec2 dustUv; varying vec3 dustWorld; varying float seed;
        void main() {
          seed = dustSeed; dustUv = uv;
          vec4 center = modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.);
          center.x += sin(time * .09 + seed) * 3.5;
          center.z += cos(time * .07 + seed * .7) * 1.4;
          center.y += sin(time * .3 + seed) * .12;
          dustWorld = center.xyz;
          vec4 view = viewMatrix * center;
          float size = length(instanceMatrix[0].xyz);
          view.xy += position.xy * size;
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: `
        uniform float time; uniform vec3 sunDirection; uniform float daylight;
        uniform vec3 lamps[8]; uniform float lampPower[8];
        varying vec2 dustUv; varying vec3 dustWorld; varying float seed;
        void main() {
          vec2 p = dustUv * 2. - 1.;
          float envelope = pow(max(0., 1. - dot(p, p)), 3.);
          float noise = .65 + .2 * sin(p.x * 9. + seed + time * .2) * sin(p.y * 7. - time * .15);
          vec3 toEye = normalize(cameraPosition - dustWorld);
          float mu = dot(toEye, -sunDirection);
          float phase = .22 + .32 / pow(max(.22, 1. + .42 * .42 - .84 * mu), 1.5);
          float illumination = daylight * phase;
          for (int i = 0; i < 8; i++) {
            float distanceToLamp = length(lamps[i] - dustWorld);
            illumination += lampPower[i] * exp(-distanceToLamp * distanceToLamp / 90.) * .45;
          }
          float nearFade = smoothstep(1.5, 7., distance(cameraPosition, dustWorld));
          float opacity = (seed < 28. ? .028 : .12) * envelope * noise * nearFade;
          opacity *= .15 + min(1.2, illumination);
          if (opacity < .001) discard;
          gl_FragColor = vec4(mix(vec3(.38,.34,.28), vec3(.91,.79,.59), min(1., illumination)), opacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    this.mesh = new THREE.InstancedMesh(geometry, material, count);
    this.mesh.name = 'CT2SunlitAirborneDust'; this.mesh.frustumCulled = false;
    this.mesh.userData.ignoreNavigation = true; this.mesh.userData.ignoreCamera = true;
    const dummy = new THREE.Object3D();
    let randomSeed = 921;
    const random = () => ((randomSeed = (Math.imul(randomSeed, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < count; i++) {
      // Forecourt and open verges only; no particles inside the data centre.
      const x = (random() - .5) * 170, z = 6 + random() * 100;
      dummy.position.set(x, i < 28 ? .5 + random() * 1.2 : .3 + random() ** 2 * 7, z);
      dummy.scale.setScalar(i < 28 ? 7 + random() * 7 : .025 + random() * .06);
      dummy.updateMatrix(); this.mesh.setMatrixAt(i, dummy.matrix);
    }
    world.root.add(this.mesh);
  }
  update(delta) {
    this.uniforms.time.value += Math.min(.1, delta);
    const world = this.world;
    if (world.sun) {
      this.uniforms.sunDirection.value.copy(world.sun.position).sub(world.sun.target.position).normalize();
      this.uniforms.daylight.value = THREE.MathUtils.clamp((world.sun.intensity - .08) / 2.45, 0, 1);
    }
    for (let i = 0; i < 8; i++) {
      const lamp = world.streetLights?.[i];
      this.uniforms.lampPower.value[i] = lamp ? lamp.intensity / 318 : 0;
      if (lamp) this.uniforms.lamps.value[i].copy(lamp.position);
    }
  }
}
