import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { tuneIndustrialMaterial, createFacadeLighting } from '../src/world/shared/ArchitecturalLighting.js';
import { FixtureLights } from '../src/world/shared/FixtureLights.js';

test('diffuse industrial atlases no longer render as unlit fully metallic facades', () => {
  const facade = new THREE.MeshStandardMaterial({ metalness: 1, roughness: 1 });
  const color = facade.color.clone();
  tuneIndustrialMaterial(facade, { facade: true });
  assert.equal(facade.metalness,.08);assert.equal(facade.roughness,.76);
  assert.ok(facade.color.equals(color));
  const mapped = new THREE.MeshStandardMaterial({metalness:1,metalnessMap:new THREE.Texture()});
  tuneIndustrialMaterial(mapped);assert.equal(mapped.metalness,1);
});

test('facade mounts follow actual surfaces rather than empty bounding-box space', () => {
  const root=new THREE.Group();
  const wall=new THREE.Mesh(new THREE.BoxGeometry(20,12,5),new THREE.MeshStandardMaterial());
  root.add(wall);root.updateMatrixWorld(true);
  const looseBounds=new THREE.Box3(new THREE.Vector3(-12,-6,-5),new THREE.Vector3(12,6,14));
  const rig=createFacadeLighting(root,looseBounds,{surface:wall,count:4});
  assert.equal(rig.lights.length,4);
  for (const light of rig.lights) {
    assert.ok(Math.abs(light.position.z-(2.5+.2+3.2))<1e-6);
    assert.ok(light.intensity>0);assert.equal(light.castShadow,false);
  }
  assert.ok(rig.emitter.emissiveIntensity>1);
});

test('bounded street lighting keeps campus anchors while lighting the camera neighborhood', () => {
  const scene=new THREE.Scene();const positions=[0,10,100].map(x=>new THREE.Vector3(x,7,0));
  const rig=new FixtureLights(scene,[],{positions,color:'#ffe1ac',intensity:100,distance:40,maxLights:2,anchorCount:1,focus:new THREE.Vector3()});
  rig.update(new THREE.Vector3(100,7,0));
  assert.equal(rig.sources.length,3);assert.equal(rig.lights.length,2);
  assert.deepEqual(rig.selected,[0,2]);
  positions[0].x=999;assert.equal(rig.sources[0].x,0);
});


test('the South Africa campus lights every authored pole through a bounded pool', async () => {
  const { SouthAfricaWorld }=await import('../src/world/southafrica/SouthAfricaWorld.js');
  const { SITE_LAMPS,DISTRICT_LAMPS }=await import('../src/world/southafrica/SouthAfricaDistrictLayout.js');
  const scene=new THREE.Scene(),world=new SouthAfricaWorld(scene);
  world.root=new THREE.Group();scene.add(world.root);
  world.dataCenter=new THREE.Mesh(new THREE.BoxGeometry(86,20,90),new THREE.MeshStandardMaterial());
  world.dataCenter.position.set(0,10,-80);world.root.add(world.dataCenter);
  world.lampHeads={material:new THREE.MeshStandardMaterial()};world.root.updateMatrixWorld(true);
  world.addLighting();
  assert.equal(world.streetLightPool.sources.length,SITE_LAMPS.length+DISTRICT_LAMPS.length);
  assert.equal(world.streetLights.length,8);assert.equal(world.facadeLights.length,4);
  assert.equal(world.streetLightPool.anchored.length,4);assert.equal(world.moonKey.isDirectionalLight,true);
  for(const light of world.lights.filter(light=>light.isLight)) assert.ok(Number.isFinite(light.intensity));
  world.updateFixtureLights({position:new THREE.Vector3(120,12,120)});
  assert.equal(world.streetLights.length,8);
});
