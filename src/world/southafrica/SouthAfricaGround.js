import * as THREE from 'three';
import { createSouthAfricaSurfaceMaterial } from './SouthAfricaSurfaceMaterial.js';
import { createDryGrassGeometry } from './SouthAfricaGrassGeometry.js';
import { DRY_SCRUB_PATCHES } from './SouthAfricaVegetationLayout.js';
import { tuneFoliageMaterial } from './SouthAfricaFoliage.js';
import { canPlant, SITE_LAMPS } from './SouthAfricaDistrictLayout.js';
import { CT2_SITE_LAYOUT } from './SouthAfricaSiteLayout.js';
import { createSouthAfricaRoads } from './SouthAfricaRoads.js';
import { createSouthAfricaSurroundings } from './SouthAfricaSurroundings.js';

import { southAfricaTerrainHeight as terrainHeight, createSouthAfricaTerrainGeometry } from './SouthAfricaTerrain.js';

function loadGroundTexture(name, file, color = true) {
  const texture = new THREE.TextureLoader().load(`/textures/southafrica/ct2-pbr-v2/${file}`);
  texture.name = `CT2PBR-${name}`;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  return texture;
}

function createTerrain(material) {
  const geometry = createSouthAfricaTerrainGeometry();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.userData.ignoreNavigation = true;
  return mesh;
}

function addGrass(root) {
  const geometry = createDryGrassGeometry(9, .32);
  const material = tuneFoliageMaterial(new THREE.MeshStandardMaterial({
    color: '#ffffff', vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide,
  }), { straw: true });
  const grass = new THREE.InstancedMesh(geometry, material, 16000);
  grass.name = 'CT2ClusteredDryGrass';
  grass.userData.ignoreNavigation = true;
  const transform = new THREE.Object3D();
  let seed = 33791;
  const random = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return seed / 4294967296;
  };
  const patches = DRY_SCRUB_PATCHES;
  let placed = 0;
  for (let index = 0; index < 100000 && placed < grass.instanceMatrix.count; index += 1) {
    const [cx, cz, rx, rz] = patches[index % patches.length];
    const theta = random() * Math.PI * 2;
    const radius = Math.sqrt(random());
    const x = cx + Math.cos(theta) * radius * rx;
    const z = cz + Math.sin(theta) * radius * rz;
    if (!canPlant(x, z, .12)) continue;
    transform.position.set(x, terrainHeight(x, z), z);
    transform.rotation.set(0, random() * Math.PI, (random() - .5) * .2);
    const scale = .55 + random() * 1.25;
    transform.scale.set(scale, scale * (.7 + random() * .3), scale);
    transform.updateMatrix();
    grass.setMatrixAt(placed++, transform.matrix);
    const tint = random();
    grass.setColorAt(placed - 1, new THREE.Color().setRGB(.88 + tint * .12,
      .84 + tint * .14, .7 + tint * .22));
  }
  grass.count = placed;
  grass.instanceMatrix.needsUpdate = true;
  grass.computeBoundingSphere();
  root.add(grass);
  return grass;
}

function addPerimeterFence(root) {
  const metal = new THREE.MeshStandardMaterial({ color: '#56615b', metalness: .35, roughness: .72 });
  const postPositions = [];
  for (const x of [-53, 53]) for (let z = -63; z >= -135; z -= 8) postPositions.push([x, z]);
  for (let x = -53; x <= 53; x += 8) postPositions.push([x, -135]);
  for (const x of [-53, -15, 17, 53]) postPositions.push([x, -25]);
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(.1, 2.2, .1), metal, postPositions.length);
  posts.name = 'CT2PerimeterFencePosts';
  posts.userData.ignoreNavigation = true;
  const transform = new THREE.Object3D();
  postPositions.forEach(([x, z], index) => {
    transform.position.set(x, 1.1, z);
    transform.updateMatrix();
    posts.setMatrixAt(index, transform.matrix);
  });
  posts.instanceMatrix.needsUpdate = true;
  root.add(posts);
  const sections = [
    [-53, -99, .06, 72], [53, -99, .06, 72],
    [-34, -25, 38, .06], [35, -25, 36, .06],
    [-47.5, -135, 11, .06], [42.5, -135, 21, .06],
  ];
  const rails = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), metal,
    sections.length * 3);
  rails.name = 'CT2PerimeterFenceRails';
  rails.userData.ignoreNavigation = true;
  let railIndex = 0;
  for (const [x, z, width, length] of sections) for (const y of [.45, 1.2, 2.05]) {
    transform.position.set(x, y, z);
    transform.scale.set(width, .045, length);
    transform.updateMatrix();
    rails.setMatrixAt(railIndex++, transform.matrix);
  }
  rails.instanceMatrix.needsUpdate = true;
  rails.computeBoundingSphere();
  root.add(rails);
}

function addRepeatedSiteDetails(root) {
  const metal = new THREE.MeshStandardMaterial({ color: '#565c59', metalness: .6, roughness: .5 });
  const transform = new THREE.Object3D();
  const lampPositions = SITE_LAMPS;
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(.075, .12, 7, 7), metal, lampPositions.length);
  poles.name = 'CT2RoadLightPoles';
  poles.userData.ignoreNavigation = true;
  const arms = new THREE.InstancedMesh(new THREE.BoxGeometry(1, .09, .12), metal, lampPositions.length);
  arms.name = 'CT2RoadLightArms';
  arms.userData.ignoreNavigation = true;
  const lampMaterial = new THREE.MeshStandardMaterial({
    color: '#fff2cf', emissive: '#ffc987', emissiveIntensity: 1, metalness: 0, roughness: .35, toneMapped: false,
  });
  const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(.62, .16, .4), lampMaterial, lampPositions.length);
  heads.name = 'CT2RoadLightHeads';
  heads.userData.ignoreNavigation = true;
  lampPositions.forEach(({ x, z, dx, dz, reach = 1.18 }, index) => {
    transform.rotation.set(0, -Math.atan2(dz, dx), 0);
    transform.scale.set(1, 1, 1);
    transform.position.set(x, 3.5, z);
    transform.updateMatrix();
    poles.setMatrixAt(index, transform.matrix);
    transform.position.set(x + dx * reach / 2, 7.03, z + dz * reach / 2);
    transform.scale.set(reach, 1, 1);
    transform.updateMatrix();
    arms.setMatrixAt(index, transform.matrix);
    transform.position.set(x + dx * reach, 6.98, z + dz * reach);
    transform.scale.set(1, 1, 1);
    transform.updateMatrix();
    heads.setMatrixAt(index, transform.matrix);
  });
  poles.instanceMatrix.needsUpdate = true;
  arms.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;
  root.add(poles, arms, heads);
  return { poles, arms, heads, lampPositions };
}

function addFacilityGround(root, concrete, plantedGround) {
  const pad = CT2_SITE_LAYOUT.servicePad;
  const forecourt = new THREE.Mesh(new THREE.BoxGeometry(100, .08, 18), concrete);
  forecourt.name = 'CT2LobbyForecourt';
  forecourt.position.set(0, -.005, -17);
  forecourt.receiveShadow = true;
  forecourt.userData.ignoreNavigation = true;
  root.add(forecourt);

  const bedMaterial = plantedGround;
  const bedGeometry = new THREE.BoxGeometry(12, .11, 3.2);
  for (const x of [-33, 33]) {
    const bed = new THREE.Mesh(bedGeometry, bedMaterial);
    bed.name = 'CT2FacadePlantingBed';
    bed.position.set(x, .085, -9.7);
    bed.receiveShadow = true;
    bed.userData.ignoreNavigation = true;
    root.add(bed);
  }
  const serviceApron = new THREE.Mesh(
    new THREE.BoxGeometry(pad.width, .1, pad.length), concrete,
  );
  serviceApron.name = 'CT2RaisedServiceApron';
  serviceApron.position.set(pad.x, -.01, pad.z);
  serviceApron.receiveShadow = true;
  serviceApron.userData.ignoreNavigation = true;
  root.add(serviceApron);

  const vergeGeometry = new THREE.BoxGeometry(7, .045, 116);
  for (const x of [-70, 70]) {
    const verge = new THREE.Mesh(vergeGeometry, plantedGround);
    verge.name = 'CT2PerimeterLandscapeVerge';
    verge.position.set(x, -.024, -82);
    verge.receiveShadow = true;
    verge.userData.ignoreNavigation = true;
    root.add(verge);
  }

  const rearYard = new THREE.Mesh(new THREE.BoxGeometry(76, .09, 11), concrete);
  rearYard.name = 'CT2RearMaintenanceYard';
  rearYard.position.set(0, -.005, -152);
  rearYard.receiveShadow = true;
  rearYard.userData.ignoreNavigation = true;
  root.add(rearYard);
  const unitMaterial = new THREE.MeshStandardMaterial({ color: '#747e7f', roughness: .82, metalness: .16 });
  const units = new THREE.InstancedMesh(new THREE.BoxGeometry(4.4, 2.2, 6.7), unitMaterial, 4);
  units.name = 'CT2RearServiceEquipment';
  units.userData.ignoreNavigation = true;
  const transform = new THREE.Object3D();
  [-25, -8, 8, 25].forEach((x, index) => {
    transform.position.set(x, 1.16, -152);
    transform.updateMatrix();
    units.setMatrixAt(index, transform.matrix);
  });
  units.instanceMatrix.needsUpdate = true;
  root.add(units);
}

export function createSouthAfricaGround(root) {
  const textures = {
    earth: loadGroundTexture('DrySoil', 'soil-color.png'),
    asphalt: loadGroundTexture('RoadAsphalt', 'asphalt-color.png'),
    concrete: loadGroundTexture('IndustrialConcrete', 'concrete-color.png'),
    earthRoughness: loadGroundTexture('DrySoilRoughness', 'soil-roughness.png', false),
    earthNormal: loadGroundTexture('DrySoilNormal', 'soil-normal.png', false),
    asphaltRoughness: loadGroundTexture('RoadAsphaltRoughness', 'asphalt-roughness.png', false),
    asphaltNormal: loadGroundTexture('RoadAsphaltNormal', 'asphalt-normal.png', false),
    concreteRoughness: loadGroundTexture('IndustrialConcreteRoughness', 'concrete-roughness.png', false),
    concreteNormal: loadGroundTexture('IndustrialConcreteNormal', 'concrete-normal.png', false),
  };
  const materials = {
    // All pieces share a world-space stochastic PBR field at a physical metre
    // scale; no mesh or instance introduces a new texture origin.
    earth: createSouthAfricaSurfaceMaterial('DrySoil', textures.earth, 1.3,
      { roughness: textures.earthRoughness, normal: textures.earthNormal },
      { depthBias: 1, saturation: 1.24, tint: [1.10, .97, .86], terrainRelief: true }),
    asphalt: createSouthAfricaSurfaceMaterial('RoadAsphalt', textures.asphalt, 3.2,
      { roughness: textures.asphaltRoughness, normal: textures.asphaltNormal },
      // Weathered charcoal asphalt: preserve grain without crushing the road
      // and parking areas to black under the exhibition's colour treatment.
      { mean: [.057301,.055527,.054489], tint: [3.4, 3.0, 2.35], saturation: .3,
        detailStrength: .18, macroStrength: .035, roughness: .96, depthBias: -1 }),
    concrete: createSouthAfricaSurfaceMaterial('IndustrialConcrete', textures.concrete, 2.8,
      { roughness: textures.concreteRoughness, normal: textures.concreteNormal },
      { mean: [.311355,.301325,.268611], detailStrength: .22, macroStrength: .055, roughness: .88 }),
  };
  materials.vegetation = createSouthAfricaSurfaceMaterial('DrySoilVerges', textures.earth, 1.3,
    { roughness: textures.earthRoughness, normal: textures.earthNormal },
    { saturation: 1.24, tint: [1.10, .97, .86] });
  // Dry verges share the exact soil field, rather than green rectangular decals.
  materials.vegetation.color.set('#ffffff');
  const earth = createTerrain(materials.earth);
  materials.earth.vertexColors = true;
  earth.name = 'SouthAfricaEndlessPlain';
  root.add(earth);
  addFacilityGround(root, materials.concrete, materials.vegetation);
  createSouthAfricaRoads(root, materials);
  createSouthAfricaSurroundings(root, materials);
  addPerimeterFence(root);
  const grass = addGrass(root);
  const details = addRepeatedSiteDetails(root);

  // Navigation indexes only the near activity zone, never the 1.8 km visual
  // plane. The latter would otherwise create hundreds of thousands of cells.
  const walkable = new THREE.Mesh(
    new THREE.PlaneGeometry(100, 100), new THREE.MeshBasicMaterial({ visible: false }),
  );
  walkable.name = 'CT2NavigationSurface';
  walkable.rotation.x = -Math.PI * .5;
  walkable.userData.isHitVolume = true;
  root.add(walkable);
  return { earth, walkable, grass, textures, ...details };
}
