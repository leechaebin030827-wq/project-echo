import * as THREE from 'three';
import { useObjectPickBox } from '../../interaction/InteractionPickBox.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { replaceEchoModel } from '../shared/EchoModel.js';
import { getLocalSkyHour, getSkyVisibility } from '../shared/SkyDetail.js';
import { createSouthAfricaGround } from './SouthAfricaGround.js';
import { createSouthAfricaKit } from './SouthAfricaKit.js';
import { DISTRICT_LAMPS, SITE_LAMPS } from './SouthAfricaDistrictLayout.js';
import { FixtureLights } from '../shared/FixtureLights.js';
import { createFacadeLighting } from '../shared/ArchitecturalLighting.js';
import { CT2_SITE_LAYOUT } from './SouthAfricaSiteLayout.js';
import { SOUTH_AFRICA_INTERACTIONS } from '../../content/SouthAfricaInteractions.js';
import { SouthAfricaDust } from './SouthAfricaDust.js';
import { SouthAfricaTopos } from './SouthAfricaTopos.js';
import { addSouthAfricaParking } from './SouthAfricaParking.js';

export class SouthAfricaWorld {
  constructor(scene) {
    this.scene = scene;
    this.cameraFar = 3500;
    this.root = null;
    this.echo = null;
    this.echoBox = new THREE.Box3();
    this.echoCenter = new THREE.Vector3();
    this.echoSize = new THREE.Vector3();
    this.echoSphere = new THREE.Sphere();
    this.bounds = new THREE.Box3();
    this.size = new THREE.Vector3();
    this.center = new THREE.Vector3();
    this.walkableRoots = [];
    this.interactiveRegions = [];
    this.lights = null;
  }

  async load({ visible = true } = {}) {
    this.root = new THREE.Group();
    this.root.name = 'SouthAfricaWorld';
    this.root.userData.disableVertexSnap = true;
    this.root.visible = visible;

    const site = createSouthAfricaGround(this.root);
    this.ground = site.earth;
    this.walkableRoots = [site.walkable];
    this.grass = site.grass;
    this.siteTextures = site.textures;
    this.lampHeads = site.heads;
    this.districtLampHeads = this.root.getObjectByName('CT2DistrictLampHeads');

    const echoMount = new THREE.Group();
    echoMount.name = 'echo';
    echoMount.scale.setScalar(4);
    this.root.add(echoMount);
    const [echo, buildingGltf, plantGltf, securityGltf] = await Promise.all([
      replaceEchoModel(echoMount),
      new GLTFLoader().loadAsync(CT2_SITE_LAYOUT.building.url),
      new GLTFLoader().loadAsync('/models/southafrica/plant_5.runtime.glb'),
      new GLTFLoader().loadAsync('/models/southafrica/security_5.lite.glb'),
      addSouthAfricaParking(this.root),
    ]);
    this.echo = echo;
    this.siteAssets = createSouthAfricaKit(plantGltf, securityGltf);
    // Decorative instances already opt out individually; the parent bounds
    // must not turn the entire landscaped site into one giant obstacle.
    this.siteAssets.userData.ignoreNavigation = true;
    this.root.add(this.siteAssets);
    this.dataCenter = buildingGltf.scene;
    this.dataCenter.name = 'CT2DataCenter';
    this.dataCenter.position.fromArray(CT2_SITE_LAYOUT.building.position);
    this.dataCenter.scale.setScalar(CT2_SITE_LAYOUT.building.scale);
    this.dataCenter.traverse((object) => {
      if (!object.isMesh) return;
      object.castShadow = false;
      object.receiveShadow = true;
      for (const material of (Array.isArray(object.material) ? object.material : [object.material])) {
        if (!material?.isMeshStandardMaterial) continue;
        material.metalness = .06;
        material.roughness = .88;
        if (material.normalScale) material.normalScale.set(.35, .35);
      }
    });
    this.root.add(this.dataCenter);
    this.dataCenter.updateMatrixWorld(true);
    const buildingBox = new THREE.Box3().setFromObject(this.dataCenter);
    this.dataCenter.position.y -= buildingBox.min.y;
    this.echo.updateMatrixWorld(true);
    this.echoBox.setFromObject(this.echo);
    this.echo.position.y -= this.echoBox.min.y;
    this.echo.updateMatrixWorld(true);
    this.echoBox.setFromObject(this.echo);
    this.echoBox.getCenter(this.echoCenter);
    this.echoBox.getSize(this.echoSize);
    this.echoBox.getBoundingSphere(this.echoSphere);
    this.topos = new SouthAfricaTopos(this);
    await this.topos.loadShells();
    this.dataCenter.updateWorldMatrix(true, true);
    const dataCenterBounds = new THREE.Box3().setFromObject(this.dataCenter);
    const dataCenterSize = dataCenterBounds.getSize(new THREE.Vector3());
    const dataCenterMeshes = [];
    this.dataCenter.traverse(object => { if (object.isMesh) dataCenterMeshes.push(object); });
    const dataCenterRegion = {
      name: 'Data Center', bounds: dataCenterBounds,
      center: dataCenterBounds.getCenter(new THREE.Vector3()), size: dataCenterSize,
      radius: dataCenterBounds.getBoundingSphere(new THREE.Sphere()).radius,
      meshes: dataCenterMeshes,
      focusDistance: Math.max(38, dataCenterBounds.getBoundingSphere(new THREE.Sphere()).radius * 1.25),
      content: SOUTH_AFRICA_INTERACTIONS['Data Center'],
    };
    useObjectPickBox(dataCenterRegion, this.dataCenter);
    this.interactiveRegions.push(dataCenterRegion, ...this.topos.regions);

    this.bounds.set(new THREE.Vector3(-95, -.2, -150),
      new THREE.Vector3(95, Math.max(22, this.echoBox.max.y), 70));
    this.bounds.getSize(this.size);
    this.bounds.getCenter(this.center);
    this.navigationBounds = new THREE.Box3(
      new THREE.Vector3(-48, -.2, -48),
      new THREE.Vector3(48, 1.2, 48),
    );
    this.characterRoutes = [9.5, 12, 14].map((radius) => Array.from({ length: 48 }, (_, index) => {
      const angle = index / 48 * Math.PI * 2;
      return new THREE.Vector3(this.echoCenter.x + Math.cos(angle) * radius, 0,
        this.echoCenter.z + Math.sin(angle) * radius);
    }));
    this.farOrbitScale = .8;
    this.overviewTarget = new THREE.Vector3(0, 4, -48);
    this.preferredArrivalAngle = Math.PI * .42;
    this.dust = new SouthAfricaDust(this);
    this.scene.add(this.root);
    return this;
  }

  addLighting() {
    const hemisphere = new THREE.HemisphereLight('#a9d6ef', '#6d5734', 1);
    const sun = new THREE.DirectionalLight('#ffe1ac', 2);
    sun.target.position.copy(this.echoCenter);
    const echoRim = new THREE.PointLight('#ffba82', .6, 28, 2);
    echoRim.position.copy(this.echoCenter).add(new THREE.Vector3(-5, 7, -4));
    const moonFill = new THREE.AmbientLight('#9aaabd', 0);
    const moonKey = new THREE.DirectionalLight('#b6cce2', 0);
    moonKey.name = 'CT2MoonKey'; moonKey.position.set(-85, 70, 85);
    const buildingBounds = new THREE.Box3().setFromObject(this.dataCenter);
    moonKey.target.position.copy(buildingBounds.getCenter(new THREE.Vector3()));
    this.scene.add(hemisphere, sun, sun.target, echoRim, moonFill, moonKey, moonKey.target);
    this.hemisphere = hemisphere;
    this.sun = sun;
    this.echoRim = echoRim;
    this.moonFill = moonFill;
    this.moonKey = moonKey;
    // Every pole participates; only eight real lights enter the
    // shader. The rest retain their visible emissive heads across the district.
    const sources = [
      ...SITE_LAMPS.map(p => new THREE.Vector3(p.x + (p.dx ?? (p.x < 0 ? 1 : -1)) * (p.reach ?? 1.18), 6.9, p.z + (p.dz ?? 0) * (p.reach ?? 1.18))),
      ...DISTRICT_LAMPS.map(p => new THREE.Vector3(p.x + (p.x < 0 ? 3.8 : -3.8), 7.25, p.z)),
    ];
    this.streetLightPool = new FixtureLights(this.scene, [], {
      positions: sources, color: '#ffe1ac', intensity: 0, distance: 42,
      maxLights: 8, anchorCount: 4, focus: this.echoCenter,
    });
    this.streetLights = this.streetLightPool.lights;
    this.facadeLighting = createFacadeLighting(this.root, buildingBounds, {
      axis: 'z', count: 4, intensity: 0, distance: 32, height: 6.5,
      name: 'CT2FacadeWash', surface: this.dataCenter,
    });
    this.facadeLights = this.facadeLighting.lights;
    this.lights = [hemisphere, sun, sun.target, echoRim, moonFill, moonKey, moonKey.target,
      ...this.streetLights, ...this.facadeLights];
    this.updateSunLighting();
  }

  updateSunLighting() {
    const { hour, solarTimes } = getLocalSkyHour('southafrica');
    const { daylight } = getSkyVisibility(hour, solarTimes);
    const dayProgress = THREE.MathUtils.clamp(
      (hour - solarTimes.sunrise) / Math.max(.1, solarTimes.sunset - solarTimes.sunrise), 0, 1,
    );
    const sunElevation = Math.max(.05, Math.sin(dayProgress * Math.PI));
    const sunAngle = THREE.MathUtils.lerp(-Math.PI * .78, Math.PI * .22, dayProgress);

    this.hemisphere.intensity = .46 + daylight * .81;
    this.sun.intensity = .08 + daylight * 2.45;
    this.sun.position.set(
      Math.cos(sunAngle) * 130,
      8 + sunElevation * 125,
      Math.sin(sunAngle) * 130,
    );
    this.echoRim.intensity = .25 + daylight * .55;
    this.moonFill.intensity = .22 * (1 - daylight);
    // A restrained sky-bounce fill keeps the front readable when the daytime
    // sun is behind the building; at night it becomes a cooler directional key.
    this.moonKey.intensity = .5 * daylight + .95 * (1 - daylight);
    this.moonKey.color.set('#d5dde1').lerp(new THREE.Color('#b6cce2'), 1 - daylight);
    for (const light of this.streetLights) light.intensity = 8 + (1 - daylight) * 310;
    for (const light of this.facadeLights) light.intensity = 12 + (1 - daylight) * 80;
    this.lampHeads.material.emissiveIntensity = .7 + (1 - daylight) * 5.3;
    this.facadeLighting.emitter.emissiveIntensity = .8 + (1 - daylight) * 4.7;
    if (this.districtLampHeads) this.districtLampHeads.material.emissiveIntensity = .6 + (1 - daylight) * 4.8;
    this.lastLightRefresh = Date.now();
  }

  updateFixtureLights(camera) {
    if (camera?.position) this.streetLightPool?.update(camera.position);
    if (Date.now() - this.lastLightRefresh > 60000) this.updateSunLighting();
  }

  update(delta, camera) {
    this.topos?.update(delta, camera);
    this.dust?.update(delta);
  }

  detach() {
    this.root?.removeFromParent();
    this.lights?.forEach((light) => light.removeFromParent());
  }

  dispose() {
    this.topos?.dispose();
    const materials = new Set();
    const textures = new Set();
    this.root?.traverse((object) => {
      if (!object.isMesh) return;
      object.geometry?.dispose();
      for (const material of (Array.isArray(object.material) ? object.material : [object.material])) {
        if (!material) continue;
        materials.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
      }
    });
    for (const texture of Object.values(this.siteTextures ?? {})) textures.add(texture);
    for (const material of materials) material.dispose();
    for (const texture of textures) texture.dispose();
    this.detach();
  }
}
