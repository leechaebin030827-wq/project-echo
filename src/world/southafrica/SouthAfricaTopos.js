import * as THREE from 'three';
import { useObjectPickBox } from '../../interaction/InteractionPickBox.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { visitorFaceCutout } from '../shared/BillboardFaceTexture.js';
import { TOPOS_COPY, toposPhaseDuration } from '../../content/SouthAfricaTopos.js';
import { WaterRunoff } from './WaterRunoff.js';
import { createSouthAfricaFlag, SOUTH_AFRICA_FLAG_SIZE } from './SouthAfricaFlag.js';
import { LandscapeMirror, MIRROR_APERTURE } from './LandscapeMirror.js';

// Same radius around ECHO, measured from the side opposite the data centre.
// Angles leave the building frontage and the 14m NPC routes clear.
export const TOPOS_LAYOUT = {
  // Authored local concept: the single Meshy request was rejected (free-plan API restriction).
  wind: { angle: -90, radius: 34, scale: 1.25, visible: true, asset: '/models/southafrica/ct2_cape_doctor.local.glb', shellHeight: 3.2 },
  water: { angle: 90, radius: 34, scale: 1.7, visible: true, asset: '/models/southafrica/ct2_cooling_relic.glb', shellHeight: 3.4 },
  mirror: { angle: -45, radius: 34, scale: 1.25, visible: true, asset: '/models/southafrica/ct2_landscape_mirror.glb', shellHeight: 4.8 },
  flag: { angle: 0, radius: 34, scale: 1, visible: true, asset: '/models/southafrica/ct2_flag_mast.glb', shellHeight: SOUTH_AFRICA_FLAG_SIZE.poleHeight },
  debug: false,
};

function surfaceTexture() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d'); ctx.fillStyle = '#d4d0c5'; ctx.fillRect(0, 0, 256, 256);
  let seed = 4387;
  const rand = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = i % 5 ? `rgba(40,35,26,${rand() * .16})` : `rgba(130,74,37,${rand() * .3})`;
    ctx.fillRect(rand() * 256, rand() * 256, .5 + rand() * 3, .5 + rand() * 8);
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping; return texture;
}

function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const item = new THREE.Mesh(geometry, material); item.position.set(x, y, z);
  item.receiveShadow = true; parent.add(item); return item;
}
const box = (p, m, x, y, z, w, h, d) => mesh(p, new THREE.BoxGeometry(w, h, d), m, x, y, z);
function rod(p, m, a, b, radius = .035) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), direction = to.clone().sub(from);
  const item = mesh(p, new THREE.CylinderGeometry(radius, radius, direction.length(), 12), m);
  item.position.copy(from).add(to).multiplyScalar(.5);
  item.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()); return item;
}
function ring(p, m, radius, tube, x, y, z) {
  return mesh(p, new THREE.TorusGeometry(radius, tube, 8, 64), m, x, y, z);
}
function plaque(parent, lines, x, y, z, width = 1.5, height = .55) {
  const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = 384;
  const ctx = canvas.getContext('2d'); ctx.fillStyle = '#c1ba9f'; ctx.fillRect(0, 0, 1024, 384);
  ctx.strokeStyle = '#665d4b'; ctx.lineWidth = 5; ctx.strokeRect(15, 15, 994, 354);
  ctx.fillStyle = '#302f29'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  lines.forEach((line, i) => { ctx.font = `${i ? 36 : 54}px monospace`; ctx.fillText(line, 512, 384 * (i + .7) / lines.length); });
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  return mesh(parent, new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ map: texture, roughness: .88, side: THREE.DoubleSide }), x, y, z);
}

// Weld each static shell by material: mechanical detail without hundreds of draws.
function batchShell(shell) {
  shell.updateMatrixWorld(true); const inverse = shell.matrixWorld.clone().invert(), groups = new Map();
  shell.traverse(item => {
    if (!item.isMesh) return;
    const geometry = item.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, item.matrixWorld));
    const list = groups.get(item.material) ?? []; list.push(geometry); groups.set(item.material, list);
  });
  shell.traverse(item => item.geometry?.dispose()); shell.clear();
  for (const [material, geometries] of groups) {
    const geometry = mergeGeometries(geometries); mesh(shell, geometry, material);
    geometries.forEach(g => g.dispose());
  }
}

// Reuse each static mesh/material in three instances, rather than loading or
// drawing three independent GLTF trees. The centre unit keeps the live valve.
export function createCoolingCluster(scene, width, depth) {
  const cluster = new THREE.Group(); cluster.name = 'CoolingRelicCluster';
  const offsets = [[0, 0], [-width * 1.06, -depth * .6], [width * 1.06, -depth * .6]];
  scene.updateMatrixWorld(true);
  scene.traverse(source => {
    if (!source.isMesh) return;
    const instances = new THREE.InstancedMesh(source.geometry, source.material, offsets.length);
    instances.name = `${source.name || 'CoolingRelic'}-trio`;
    instances.castShadow = false; instances.receiveShadow = true;
    offsets.forEach(([x, z], index) => {
      const matrix = new THREE.Matrix4().makeTranslation(x, 0, z).multiply(source.matrixWorld);
      instances.setMatrixAt(index, matrix);
    });
    instances.computeBoundingBox(); instances.computeBoundingSphere();
    cluster.add(instances);
  });
  return cluster;
}

export class SouthAfricaTopos {
  constructor(world, layout = TOPOS_LAYOUT) {
    this.world = world; this.layout = layout; this.time = 0; this.state = null;
    this.root = new THREE.Group(); this.root.name = 'CT2Topos'; world.root.add(this.root);
    this.root.userData.ignoreNavigation = true;
    this.root.userData.ignoreCamera = true;
    this.items = {}; this.regions = []; this.portraits = []; this.faceTexture = null;
    this.texture = surfaceTexture();
    this.metal = new THREE.MeshStandardMaterial({ color: '#a3a49b', map: this.texture, roughness: .8, metalness: .42 });
    this.dark = new THREE.MeshStandardMaterial({ color: '#404749', roughness: .65, metalness: .55 });
    this.oxide = new THREE.MeshStandardMaterial({ color: '#976b45', map: this.texture, roughness: .88, metalness: .2 });
    this.ivory = new THREE.MeshStandardMaterial({ color: '#d3d1bb', map: this.texture, roughness: .8, metalness: .16 });
    this.light = new THREE.MeshBasicMaterial({ color: '#abc6c2', transparent: true, opacity: .6 });
    const facade = new THREE.Box3().setFromObject(world.dataCenter);
    const echo = world.echoCenter ?? new THREE.Vector3();
    const outward = echo.clone().sub(facade.getCenter(new THREE.Vector3())).setY(0).normalize();
    const frontAngle = Math.atan2(outward.x, outward.z);
    for (const [id, settings] of Object.entries(layout)) {
      if (id === 'debug' || !settings.visible) continue;
      const group = new THREE.Group(); group.name = `Topos-${id}`; world.root.add(group);
      const angle = frontAngle + settings.angle * Math.PI / 180;
      group.position.set(echo.x + Math.sin(angle) * settings.radius, 0, echo.z + Math.cos(angle) * settings.radius);
      const ray = new THREE.Raycaster(new THREE.Vector3(group.position.x, 100, group.position.z), new THREE.Vector3(0, -1, 0));
      world.ground.updateWorldMatrix(true, false);
      group.position.y = (ray.intersectObject(world.ground)[0]?.point.y ?? 0) + .05;
      group.rotation.y = angle + Math.PI; group.scale.setScalar(settings.scale);
      const shell = new THREE.Group(); shell.name = 'StaticShell'; group.add(shell);
      this.items[id] = { group, shell };
      if (id === 'wind') this.createWind(group, shell);
      if (id === 'water') this.createWater(group, shell);
      if (id === 'mirror') this.createMirrors(group, shell);
      if (id === 'flag') this.createFlag(group, shell);
      batchShell(shell);
      group.updateWorldMatrix(true, true);
      const bounds = new THREE.Box3().setFromObject(group);
      const size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
      const region = { name: TOPOS_COPY[id].title, toposId: id, bounds, center, size,
        radius: bounds.getBoundingSphere(new THREE.Sphere()).radius, meshes: [group],
        cameraMode: 'topos', focusDirection: new THREE.Vector3(.24, .16, 1).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), group.rotation.y),
        focusDistance: (id === 'flag' ? 19.5 : id === 'mirror' ? 11 : 8.5) * settings.scale,
        content: { label: `${TOPOS_COPY[id].number} / ${TOPOS_COPY[id].title}`, hover: TOPOS_COPY[id].hover },
      };
      if (id === 'flag') region.focusTarget = group.localToWorld(new THREE.Vector3(2.4, 8.7, 0));
      if (id === 'mirror') {
        region.focusTarget = group.localToWorld(new THREE.Vector3(0, 2.4, .7));
        region.focusDirection = new THREE.Vector3(-.35, .10, 1).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), group.rotation.y);
        region.focusDistance = 18 * settings.scale;
        region.focusCameraHeight = group.position.y + 2.5;
      }
      useObjectPickBox(region, group, .12);
      this.regions.push(region); this.items[id].region = region;
      if (layout.debug) this.root.add(new THREE.Box3Helper(bounds, '#d7bd7d'));
    }
    // Dust and faces are effects, excluded from the stable camera/picking bounds.
    this.createDust();
    this.createFragments();
    this.runoff = new WaterRunoff(this.items.water.group, world.ground);
  }

  async loadShells() {
    await Promise.all(Object.entries(this.items).map(async ([id, item]) => {
      const url = this.layout[id].asset; if (!url) return;
      try {
        const gltf = await new GLTFLoader().loadAsync(url);
        const bounds = new THREE.Box3().setFromObject(gltf.scene);
        const size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
        const scale = (this.layout[id].shellHeight ?? 3.7) / Math.max(.001, size.y);
        gltf.scene.scale.setScalar(scale);
        gltf.scene.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
        if (id === 'mirror') {
          // Fit the generated surround to the authored panoramic aperture. The
          // live scene stays a separate flat surface, never a baked reflection.
          gltf.scene.scale.set(7.8 / Math.max(.01, size.x), 4.8 / Math.max(.01, size.y), .8 / Math.max(.01, size.z));
          gltf.scene.position.set(-center.x * gltf.scene.scale.x, -bounds.min.y * gltf.scene.scale.y, -center.z * gltf.scene.scale.z);
          this.mirror.surface.position.z = MIRROR_APERTURE.frontZ;
        }
        gltf.scene.traverse(object => {
          if (!object.isMesh) return;
          object.castShadow = false; object.receiveShadow = true;
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
            if (material.normalScale) material.normalScale.setScalar(.55);
            if (material.map) material.map.anisotropy = 8;
          }
        });
        // The procedural shell remains available for disposal and fallback.
        const displayShell = id === 'water' ? createCoolingCluster(gltf.scene, size.x * scale, size.z * scale) : gltf.scene;
        item.shell.visible = false; item.group.add(displayShell);
        item.generated = displayShell;
        item.region.meshes = [displayShell];
        if (id === 'flag') item.region.meshes.push(this.flag.mesh);
        if (id === 'mirror') item.region.meshes.push(this.mirror.surface);
        if (id === 'wind') {
          rod(item.group, this.metal, [0, 3.1, -.25], [0, 3.8, 0], .045);
          ring(item.group, this.metal, 1.1, .035, 0, 3.35, 0).rotation.x = Math.PI / 2;
          item.region.meshes.push(this.vane, ...this.plates);
        }
        if (id === 'water') {
          this.fan.visible = false;
          const front = size.z * scale / 2;
          this.valve.position.x = -.7;
          this.valve.position.z = front + .22;
          rod(item.group, this.metal, [-.7, 1.25, front - .2], [-.7, 1.25, front + .22], .085);
          item.region.meshes.push(this.valve);
          const outlet = front + .32;
          rod(item.group, this.metal, [-.7, .85, front - .1], [-.7, .85, outlet], .09);
          ring(item.group, this.dark, .09, .022, -.7, .85, outlet);
          this.runoff.setOutlet(outlet);
          item.region.focusDistance = 16.5 * this.layout[id].scale;
        }
        const effect = id === 'water' ? this.runoff.group : null;
        if (effect) item.group.remove(effect);
        item.region.bounds.setFromObject(item.group);
        useObjectPickBox(item.region, item.group, .12);
        if (effect) item.group.add(effect); item.region.bounds.getSize(item.region.size);
        item.region.bounds.getCenter(item.region.center);
        item.region.radius = item.region.bounds.getBoundingSphere(new THREE.Sphere()).radius;
      } catch (error) { console.warn(`Topos ${id}: using local procedural shell`, error); }
    }));
    await this.mirror.loadLandscapeAsset();
  }

  createWind(group, shell) {
    for (let i = 0; i < 3; i++) {
      const angle = i * Math.PI * 2 / 3, x = Math.sin(angle) * 1.1, z = Math.cos(angle) * 1.1;
      rod(shell, this.metal, [x, .12, z], [0, 3.2, 0], .065);
      box(shell, this.oxide, x, .09, z, .42, .18, .42);
    }
    rod(shell, this.metal, [0, .3, 0], [0, 4.25, 0], .085);
    ring(shell, this.metal, 1.1, .035, 0, 3.35, 0).rotation.x = Math.PI / 2;
    const vane = new THREE.Group(); vane.position.y = 3.8; group.add(vane); this.vane = vane;
    rod(vane, this.dark, [0, 0, -1.1], [0, 0, 1.15], .04);
    const arrow = mesh(vane, new THREE.ConeGeometry(.22, .65, 3), this.oxide, 0, 0, -1.1); arrow.rotation.x = -Math.PI / 2;
    box(vane, this.ivory, 0, .06, .72, .035, .45, .7);
    this.plates = [];
    for (let i = 0; i < 5; i++) {
      const pivot = new THREE.Group(); const a = i * 1.3;
      pivot.position.set(Math.sin(a), 3.35, Math.cos(a)); group.add(pivot);
      rod(pivot, this.dark, [0, 0, 0], [0, -.45, 0], .014);
      box(pivot, i % 2 ? this.ivory : this.oxide, 0, -.65, 0, .22, .4 + i * .02, .025);
      this.plates.push(pivot);
    }
    plaque(shell, ['CAPE DOCTOR', 'N  /  E  /  S  /  W', 'SE 135° · WIND INSTRUMENT'], 0, 1.5, 1.12);
  }

  createWater(group, shell) {
    box(shell, this.dark, 0, .14, 0, 3.5, .28, 2.2);
    for (const x of [-1.25, 1.25]) for (const z of [-.75, .75]) rod(shell, this.ivory, [x, .2, z], [x, 3.25, z], .075);
    for (const y of [.5, 3.1]) ring(shell, this.ivory, .82, .09, -.25, y, 0).rotation.x = Math.PI / 2;
    // A genuinely empty tank: transparent walls, dry bottom, no water surface.
    mesh(shell, new THREE.CylinderGeometry(.79, .79, 2.5, 48, 1, true),
      new THREE.MeshStandardMaterial({ color: '#adbfc1', transparent: true, opacity: .12, roughness: .3, side: THREE.DoubleSide, depthWrite: false }), -.25, 1.8, 0);
    mesh(shell, new THREE.CylinderGeometry(.8, .8, .1, 48), this.oxide, -.25, .52, 0);
    const points = [[-1.2, .7, .9], [-1.45, 1.1, .9], [-1.45, 2.8, .9], [-.9, 3.35, .9], [1.3, 3.35, .9], [1.6, 2.8, .9], [1.6, .8, .9], [1.2, .55, .9]];
    this.loop = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), true, 'centripetal');
    mesh(shell, new THREE.TubeGeometry(this.loop, 96, .07, 10, true), this.metal);
    for (const y of [1.1, 2.5]) {
      ring(shell, this.oxide, .14, .05, -1.45, y, .9).rotation.x = Math.PI / 2;
      ring(shell, this.oxide, .14, .05, 1.6, y, .9).rotation.x = Math.PI / 2;
    }
    this.valve = new THREE.Group(); this.valve.position.set(-.2, 1.25, 1.05); group.add(this.valve);
    rod(shell, this.metal, [-.2, 1.25, 0], [-.2, 1.25, 1.05], .08);
    ring(this.valve, this.oxide, .38, .045, 0, 0, 0);
    for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; rod(this.valve, this.oxide, [Math.cos(a) * -.35, Math.sin(a) * -.35, 0], [Math.cos(a) * .35, Math.sin(a) * .35, 0]); }
    this.fan = new THREE.Group(); this.fan.position.set(1.05, 2.3, .18); group.add(this.fan);
    for (let i = 0; i < 5; i++) { const blade = box(this.fan, this.dark, 0, 0, 0, .16, .65, .035); blade.rotation.z = i * Math.PI * 2 / 5; blade.geometry.translate(0, .28, 0); }
    for (const r of [.25, .45, .65]) ring(shell, this.metal, r, .017, 1.05, 2.3, .3);
    for (let i = -3; i <= 3; i++) rod(shell, this.metal, [1.05 + i * .16, 1.8, .32], [1.05 + i * .16, 2.8, .32], .012);
    plaque(shell, ['CAPE TOWN / 2018', '50 L / PERSON / DAY', 'HISTORICAL DAILY LIMIT'], -.3, 2.3, .83, 1.3, .65);
    this.dummy = new THREE.Object3D();

  }

  createMirrors(group, shell) {
    // The local shell is retained as a fallback if the generated frame cannot load.
    box(shell, this.ivory, 0, .18, 0, 8.2, .36, 1.35);
    for (const x of [-3.7, 3.7]) box(shell, this.ivory, x, 2.55, 0, .45, 4.6, .65);
    for (const y of [.46, 4.65]) box(shell, this.ivory, 0, y, 0, 7.7, .42, .65);
    this.mirror = new LandscapeMirror(group, this.world);
  }

  createFlag(group, shell) {
    mesh(shell, new THREE.CylinderGeometry(.58, .72, .3, 8), this.ivory, 0, .15, 0);
    mesh(shell, new THREE.CylinderGeometry(.055, .11, 11.6, 20), this.metal, 0, 6.1, 0);
    mesh(shell, new THREE.SphereGeometry(.09, 16, 12), this.oxide, 0, SOUTH_AFRICA_FLAG_SIZE.poleHeight, 0);
    this.flag = createSouthAfricaFlag(); group.add(this.flag.mesh);
  }

  createDust() {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d'), gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(210,191,150,.45)'); gradient.addColorStop(1, 'rgba(210,191,150,0)');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, 64, 64);
    this.dust = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false, side: THREE.DoubleSide }), 48);
    this.dust.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.dust.frustumCulled = false;
    this.dust.visible = false; this.dust.userData.ignoreNavigation = true; this.dust.userData.ignoreCameraOcclusion = true; this.root.add(this.dust);
  }
  createFragments() {
    this.fragments = [];
    for (let i = 0; i < 6; i++) {
      const geometry = new THREE.PlaneGeometry(.35, .43), uv = geometry.attributes.uv;
      for (let j = 0; j < uv.count; j++) uv.setXY(j, (uv.getX(j) + i % 3) / 3, (uv.getY(j) + Math.floor(i / 3)) / 2);
      const face = mesh(this.root, geometry, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      face.visible = false; face.userData.ignoreNavigation = true; face.userData.ignoreCameraOcclusion = true; this.fragments.push(face); this.portraits.push(face);
    }
  }

  setVisitor(session) {
    if (this.session === session && this.faceTexture) return;
    this.session = session;
    let canvas = visitorFaceCutout(session?.frame, session?.points);
    this.hasFace = !!canvas;
    if (!canvas) {
      canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 384;
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#8e9b98';
      ctx.beginPath(); ctx.ellipse(128, 130, 60, 85, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(128, 385, 120, 150, 0, 0, Math.PI * 2); ctx.fill();
    }
    this.faceTexture?.dispose(); this.faceTexture = new THREE.CanvasTexture(canvas); this.faceTexture.colorSpace = THREE.SRGBColorSpace;
    for (const face of this.portraits) { face.material.map = this.faceTexture; face.material.needsUpdate = true; }
  }
  reset() {
    this.state = null;
    if (this.valve) this.valve.rotation.z = 0;
    this.runoff?.reset();
    this.mirror?.clearCharacter();
    this.dust.visible = false; this.portraits.forEach(p => { p.visible = false; });
  }
  update(delta, camera) {
    this.time += Math.min(delta, .1);
    const s = this.state, t = this.time;
    this.flag?.update(t);
    const gust = s?.id === 'wind' && s.phase === 'gust' ? Math.sin(Math.PI * Math.min(s.elapsed / toposPhaseDuration('wind', 'gust'), 1)) : 0;
    if (this.vane) this.vane.rotation.y = s?.id === 'wind' ? -s.angle * Math.PI / 180 : Math.sin(t * .4) * .08;
    this.plates?.forEach((plate, i) => { plate.rotation.z = Math.sin(t * (2.3 + i * .17) + i) * (.035 + gust * .4); });
    if (this.valve && s?.id === 'water') this.valve.rotation.z = s.phase === 'ready' ? 0 : -Math.PI / 2 * Math.min(1, s.phase === 'dry' ? s.elapsed / .7 : 1);
    if (s?.id === 'water') this.runoff.update(s.phase, s.elapsed, toposPhaseDuration('water', s.phase));
    else this.runoff.reset();
    this.mirror?.update(delta);
    this.dust.visible = gust > .001;
    if (gust > .001 && camera) {
      const origin = this.items.wind.group.position;
      for (let i = 0; i < 48; i++) {
        const phase = (s.elapsed * .18 + i * .618) % 1;
        this.dummy.position.set(origin.x - 4 + phase * 8, origin.y + .3 + (i % 7) * .19, origin.z + Math.sin(i * 4.3) * 2 - phase * 3);
        this.dummy.quaternion.copy(camera.quaternion); this.dummy.scale.setScalar((.3 + i % 4 * .18) * gust); this.dummy.updateMatrix(); this.dust.setMatrixAt(i, this.dummy.matrix);
      }
      this.dust.instanceMatrix.needsUpdate = true;
    }
    this.fragments.forEach((face, i) => {
      face.visible = gust > .1 && this.hasFace;
      if (!face.visible) return;
      const origin = this.items.wind.group.position, phase = (s.elapsed * .2 + i / 6) % 1;
      face.position.set(origin.x - 2 + phase * 4, origin.y + 1 + Math.sin(phase * Math.PI) * 2.5, origin.z + 1 - phase * 2);
      face.rotation.set(.2 * Math.sin(t + i), t * .3 + i, Math.sin(t + i) * .3);
      face.material.opacity = Math.sin(phase * Math.PI) * gust * .65;
    });
  }

  dispose() { this.mirror?.dispose(); }
}
