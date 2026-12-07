import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { createSouthAfricaSurfaceMaterial } from './SouthAfricaSurfaceMaterial.js';
import { updateMirrorProjection, mirrorVisibleRegion } from './MirrorProjection.js';

export const MIRROR_APERTURE = Object.freeze({ width: 6.3, height: 4.1625, centerY: 2.5, frontZ: -.32 });
export const CAPE_RIDGE_URL = '/models/southafrica/cape_sandstone_ridge.glb';
export function capeGroundHeight(x, z) {
  const distant = THREE.MathUtils.smoothstep(Math.hypot(x, z + 5), 8, 28);
  return distant * (.6 + Math.sin(x * .1 + z * .035) * .7 + Math.cos(z * .12) * .35);
}

export class LandscapeMirror {
  constructor(group, world = null) {
    this.group = group; this.world = world;
    this.elapsed = 0; this.renderAge = Infinity; this.active = true;
    this.ownedGeometry = new Set(); this.ownedMaterials = new Set(); this.ownedTextures = new Set();
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.Fog('#b8c5ba', 65, 260);
    this.camera = new THREE.PerspectiveCamera(46, MIRROR_APERTURE.width / MIRROR_APERTURE.height, .1, 500);
    this.camera.position.set(0, 2.5, 18);
    this.target = new THREE.WebGLRenderTarget(1024, Math.round(1024 * MIRROR_APERTURE.height / MIRROR_APERTURE.width), { depthBuffer: true, stencilBuffer: false });
    this.target.texture.name = 'CapeTownMirrorView'; this.target.texture.generateMipmaps = false;
    this.idleMaterial = new THREE.MeshStandardMaterial({ color: '#293e43', metalness: .72, roughness: .23 });
    this.portalMaterial = new THREE.MeshBasicMaterial({ map: this.target.texture, fog: false });
    this.surface = new THREE.Mesh(new THREE.PlaneGeometry(MIRROR_APERTURE.width, MIRROR_APERTURE.height), this.portalMaterial);
    this.surface.name = 'LandscapeMirrorSurface'; this.surface.position.set(0, MIRROR_APERTURE.centerY, MIRROR_APERTURE.frontZ);
    group.add(this.surface); this.createLandscape(); this.lastEye = new THREE.Vector3(Infinity, Infinity, Infinity);
  }
  material(parameters) {
    const material = new THREE.MeshStandardMaterial(parameters); this.ownedMaterials.add(material); return material;
  }
  createLandscape() {
    this.scene.add(new THREE.HemisphereLight('#dcebf1', '#8b6947', 1.8));
    this.sun = new THREE.DirectionalLight('#fff0d4', 2.8);
    this.sun.position.set(-24, 38, 18); this.sun.target.position.set(0, 0, -8);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -30, right: 30, top: 26, bottom: -26, near: .5, far: 150 });
    this.sun.shadow.normalBias = .025; this.sun.shadow.bias = -.00015; this.scene.add(this.sun, this.sun.target);
    const sky = new Sky(); sky.scale.setScalar(400);
    sky.material.uniforms.turbidity.value = 3.2; sky.material.uniforms.rayleigh.value = 1.6;
    sky.material.uniforms.mieCoefficient.value = .004; sky.material.uniforms.sunPosition.value.copy(this.sun.position).normalize();
    sky.material.uniforms.cloudCoverage.value = .16; sky.material.uniforms.cloudDensity.value = .12;
    sky.material.uniforms.showSunDisc.value = 0;
    // Compress the analytical sky's HDR radiance before the LDR mirror target;
    // otherwise the main world's bloom turns the entire aperture white.
    sky.material.fragmentShader = sky.material.fragmentShader.replace('gl_FragColor = vec4( texColor, 1.0 );',
      'vec3 capeSky = texColor * 0.2; gl_FragColor = vec4(capeSky / (vec3(1.0) + capeSky), 1.0);');
    this.scene.add(sky); this.ownedGeometry.add(sky.geometry); this.ownedMaterials.add(sky.material);
    const textures = this.world?.siteTextures;
    const soil = textures ? createSouthAfricaSurfaceMaterial('MirrorCapeSoil', textures.earth, 1.3,
      { normal: textures.earthNormal, roughness: textures.earthRoughness },
      { saturation: 1.1, tint: [1.06, 1, .94], detailStrength: .42, macroStrength: .2 })
      : this.material({ color: '#a18b65', roughness: .96 });
    this.ownedMaterials.add(soil);
    const geometry = new THREE.PlaneGeometry(300, 280, 96, 96); geometry.rotateX(-Math.PI / 2); geometry.translate(0, 0, -90);
    const position = geometry.attributes.position;
    for (let i = 0; i < position.count; i++) position.setY(i, capeGroundHeight(position.getX(i), position.getZ(i)) - .025);
    geometry.computeVertexNormals(); this.ownedGeometry.add(geometry);
    const terrain = new THREE.Mesh(geometry, soil); terrain.name = 'CapeUndulatingGround'; terrain.receiveShadow = true; this.scene.add(terrain);
    this.createVegetation();
  }
  createVegetation() {
    // Borrow actual textured GLB parts; never dispose the world's source maps/geometry.
    for (const [name, count, height] of [['Aloe', 38, 1.25], ['Acacia', 15, 5.4], ['SmallTree', 24, 3.2], ['TallTree', 10, 6.4]]) {
      const source = this.world?.siteAssets?.getObjectByName(`CT2Plant${name}`); if (!source) continue;
      const geometry = source.geometry;
      // The split GLB parts retain shared vertex attributes and an authored
      // indexed-part bound. Recomputing scans the entire five-part atlas.
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const bounds = geometry.boundingBox, size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
      const anchor = new THREE.Matrix4().makeTranslation(-center.x, -bounds.min.y, -center.z);
      const material = source.material.clone(); material.roughness = .94; material.metalness = 0; this.ownedMaterials.add(material);
      const plants = new THREE.InstancedMesh(geometry, material, count); plants.name = `CapeMirrorGLB-${name}`;
      plants.castShadow = true; plants.receiveShadow = true;
      const transform = new THREE.Object3D(), matrix = new THREE.Matrix4();
      for (let i = 0; i < count; i++) {
        const side = i % 2 ? -1 : 1, x = side * (5 + (i * 7.13 % 29)), z = -3 - (i * 9.7 % 73);
        const scale = height / Math.max(.01, size.y) * (.7 + (i * .137 % .65));
        transform.position.set(x, capeGroundHeight(x, z), z); transform.rotation.set(0, (i * 2.399963 + height) % (Math.PI * 2), 0); transform.scale.setScalar(scale);
        transform.updateMatrix(); matrix.multiplyMatrices(transform.matrix, anchor); plants.setMatrixAt(i, matrix);
      }
      plants.instanceMatrix.needsUpdate = true; plants.computeBoundingSphere(); this.scene.add(plants);
    }
  }
  async loadLandscapeAsset() {
    const gltf = await new GLTFLoader().loadAsync(CAPE_RIDGE_URL); if (this.disposed) return;
    const bounds = new THREE.Box3().setFromObject(gltf.scene), size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
    gltf.scene.traverse(object => {
      if (!object.isMesh) return;
      this.ownedGeometry.add(object.geometry); object.receiveShadow = true;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        this.ownedMaterials.add(material); material.roughness = Math.max(.85, material.roughness ?? 1); material.metalness = 0;
        for (const texture of [material.map, material.normalMap, material.roughnessMap, material.metalnessMap, material.aoMap]) {
          if (texture) { texture.anisotropy = 4; this.ownedTextures.add(texture); }
        }
      }
    });
    for (const [index, placement] of [
      { x: -22, z: -125, width: 140, height: 16, depth: 45, yaw: .08 },
      { x: -15, z: -27, width: 18, height: 7, depth: 10, yaw: -.65 },
      { x: 10, z: -18, width: 10, height: 4.5, depth: 6, yaw: 1.1 },
      { x: -8, z: -8, width: 3.5, height: 1.3, depth: 2.8, yaw: -.3 },
    ].entries()) {
      const root = new THREE.Group(), model = index ? gltf.scene.clone(true) : gltf.scene;
      model.scale.set(placement.width / size.x, placement.height / size.y, placement.depth / size.z);
      model.position.set(-center.x * model.scale.x, -bounds.min.y * model.scale.y, -center.z * model.scale.z);
      root.add(model); root.position.set(placement.x, capeGroundHeight(placement.x, placement.z), placement.z); root.rotation.y = placement.yaw;
      root.name = `CapeSandstoneGLB-${index}`; this.scene.add(root);
    }
    this.landscapeLoaded = true; this.renderAge = Infinity;
  }
  showCharacter(entity) {
    this.clearCharacter(); this.entity = entity;
    this.actor = new THREE.Group(); this.actor.name = 'SameVisitorInCapeLandscape';
    const model = clone(entity.model); this.actor.add(model); this.actorMaterials = new Set();
    model.traverse(object => {
      if (!object.isMesh) return;
      const materials = (Array.isArray(object.material) ? object.material : [object.material]).map(source => {
        const material = source.clone(); this.actorMaterials.add(material);
        material.emissiveIntensity = Math.min(material.emissiveIntensity ?? 0, .1); return material;
      });
      object.material = Array.isArray(object.material) ? materials : materials[0];
      object.frustumCulled = false; object.castShadow = true; object.receiveShadow = true;
    });
    const sourceBones = [], targetBones = [];
    entity.model.traverse(object => { if (object.isBone) sourceBones.push(object); });
    model.traverse(object => { if (object.isBone) targetBones.push(object); });
    this.bones = sourceBones.map((bone, i) => [bone, targetBones[i]]).filter(([, target]) => target);
    this.remoteHead = entity.headBone ? model.getObjectByName(entity.headBone.name) : null;
    this.scene.add(this.actor); this.active = true; this.surface.material = this.portalMaterial;
    this.renderAge = Infinity; this.elapsed = 0; this.sun.shadow.needsUpdate = true; this.update(0);
  }
  update(delta) {
    if (!this.active) return;
    this.elapsed += Math.min(delta, .1); this.renderAge += delta;
    if (!this.actor || !this.entity) return;
    for (const [source, target] of this.bones) {
      target.position.copy(source.position); target.quaternion.copy(source.quaternion); target.scale.copy(source.scale);
    }
    this.group.updateWorldMatrix(true, false); this.entity.root.updateWorldMatrix(true, false);
    const position = this.group.worldToLocal(this.entity.root.getWorldPosition(new THREE.Vector3()));
    const scale = this.group.getWorldScale(new THREE.Vector3());
    this.actor.scale.copy(this.entity.root.getWorldScale(new THREE.Vector3())).divide(scale);
    this.actor.position.set(position.x, capeGroundHeight(position.x, -(position.z - MIRROR_APERTURE.frontZ)), -(position.z - MIRROR_APERTURE.frontZ));
    const direction = new THREE.Vector3(0, 0, 1).applyQuaternion(this.entity.root.getWorldQuaternion(new THREE.Quaternion()));
    direction.transformDirection(this.group.matrixWorld.clone().invert()); this.actor.rotation.y = Math.atan2(direction.x, -direction.z);
  }
  render(renderer, viewer) {
    if (!this.active) return false;
    this.surface.updateWorldMatrix(true, false);
    if (viewer) {
      viewer.updateMatrixWorld(true);
      const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(viewer.projectionMatrix, viewer.matrixWorldInverse));
      if (!frustum.intersectsBox(new THREE.Box3().setFromObject(this.surface))) return false;
      const region = mirrorVisibleRegion(viewer, this.group, MIRROR_APERTURE);
      if (!region || !updateMirrorProjection(this.camera, viewer, this.group, region)) return false;
      this.target.texture.repeat.set(1 / region.uSize, 1 / region.vSize);
      this.target.texture.offset.set(-region.u / region.uSize, -region.v / region.vSize);
      this.target.texture.updateMatrix();
      const portrait = region.vSize < .45;
      const width = portrait ? 1024 : 1024, height = portrait ? 1536 : 677;
      if (this.target.height !== height) { this.target.setSize(width, height); this.renderAge = Infinity; }
      this.viewRegion = region;
    }
    const viewChanged = this.lastEye.distanceToSquared(this.camera.position) > .000001
      || !this.lastProjection?.equals(this.camera.projectionMatrix);
    if (!viewChanged && this.renderAge < 1 / 30) return false;
    const previous = { target: renderer.getRenderTarget(), autoClear: renderer.autoClear,
      toneMapping: renderer.toneMapping, xr: renderer.xr.enabled,
      viewport: renderer.getViewport(new THREE.Vector4()), scissor: renderer.getScissor(new THREE.Vector4()),
      scissorTest: renderer.getScissorTest(), shadows: renderer.shadowMap?.enabled };
    try {
      renderer.xr.enabled = false; renderer.autoClear = true; renderer.toneMapping = THREE.NoToneMapping;
      if (renderer.shadowMap) renderer.shadowMap.enabled = true;
      renderer.setRenderTarget(this.target); renderer.setScissorTest(false); renderer.render(this.scene, this.camera);
      this.lastEye.copy(this.camera.position); this.lastProjection = this.camera.projectionMatrix.clone();
      this.renderAge = 0; return true;
    } finally {
      renderer.setRenderTarget(previous.target); renderer.setViewport(previous.viewport); renderer.setScissor(previous.scissor);
      renderer.setScissorTest(previous.scissorTest); renderer.autoClear = previous.autoClear;
      renderer.toneMapping = previous.toneMapping; renderer.xr.enabled = previous.xr;
      if (renderer.shadowMap) renderer.shadowMap.enabled = previous.shadows;
    }
  }
  clearCharacter() {
    if (this.actor) {
      const skeletons = new Set(); this.actor.traverse(object => { if (object.isSkinnedMesh) skeletons.add(object.skeleton); });
      skeletons.forEach(skeleton => skeleton.dispose());
      this.actor.removeFromParent(); this.actorMaterials.forEach(material => material.dispose());
    }
    this.actor = null; this.entity = null; this.bones = []; this.remoteHead = null;
    this.active = !this.disposed; this.surface.material = this.portalMaterial;
  }

  getPortraitPose(viewer) {
    if (!this.actor || !this.entity) return null;
    this.scene.updateMatrixWorld(true);
    const head = this.remoteHead
      ? this.entity.headOffset.clone().applyMatrix4(this.remoteHead.matrixWorld)
      : this.actor.position.clone().add(new THREE.Vector3(0, (this.entity.height ?? 2.2) * .85, 0));
    const position = this.group.localToWorld(new THREE.Vector3(head.x, head.y, MIRROR_APERTURE.frontZ + 6.8));
    const target = this.group.localToWorld(new THREE.Vector3(head.x, head.y, MIRROR_APERTURE.frontZ + head.z));
    const distance = position.distanceTo(target), faceFrameHeight = (this.entity.height ?? 2.2) * .9;
    const zoom = THREE.MathUtils.clamp(2 * distance * Math.tan(THREE.MathUtils.degToRad(viewer.fov / 2)) / faceFrameHeight, 1, 2.2);
    return { position, target, zoom };
  }
  dispose() {
    this.disposed = true; this.clearCharacter(); this.target.dispose(); this.sun.shadow.dispose();
    this.ownedGeometry.forEach(geometry => geometry.dispose()); this.ownedMaterials.forEach(material => material.dispose());
    this.ownedTextures.forEach(texture => texture.dispose());
    this.surface.geometry.dispose(); this.portalMaterial.dispose(); this.idleMaterial.dispose(); this.scene.clear();
  }
}
