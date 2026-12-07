import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { CameraVisibility } from '../src/camera/CameraVisibility.js';
import { StaticBoundsIndex } from '../src/camera/StaticBoundsIndex.js';
import { AsyncFrameCapture, copyFlippedRows } from '../src/ui/AsyncFrameCapture.js';
import { CharacterEntity } from '../src/characters/CharacterEntity.js';
import { loadAssetsIncrementally } from '../src/performance/loadAssetsIncrementally.js';

const v=(x,y,z)=>new THREE.Vector3(x,y,z);
const boxes=Array.from({length:10000},(_,i)=>{
  const x=(i%100)*4,z=Math.floor(i/100)*4;
  return new THREE.Box3(v(x,0,z),v(x+1,3+(i%9),z+1));
});

test('spatial index reduces a local 10,000-obstacle query to a small candidate set',()=>{
  const index=new StaticBoundsIndex(boxes);
  const result=index.query(100,-Infinity,100,106,Infinity,106);
  const expected=boxes.filter(b=>b.intersectsBox(new THREE.Box3(v(100,-1000,100),v(106,1000,106))));
  for(const box of expected) assert.ok(result.includes(box));
  assert.ok(result.length<80,`${result.length} candidates`);
  assert.ok(index.visited<150,`${index.visited} tree nodes`);
});

test('indexed visibility matches brute-force collision results across random rays and padding',()=>{
  const fast=new CameraVisibility(boxes);
  const brute=new CameraVisibility(boxes);
  brute.index={query:()=>boxes};
  let seed=35;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<300;i++) {
    const from=v(random()*400,random()*15,random()*400);
    const to=v(random()*400,random()*15,random()*400);
    const padding=random();
    assert.equal(fast.clear(from,to,padding),brute.clear(from,to,padding));
    const a=from.clone(),b=from.clone(); fast.clearCamera(a);brute.clearCamera(b);
    assert.deepEqual(a.toArray(),b.toArray());
  }
});

test('revisiting an unchanged orbit reuses its visibility plan',()=>{
  const visibility=new CameraVisibility([]);
  let calls=0;
  const original=visibility.computeOrbit.bind(visibility);
  visibility.computeOrbit=(...args)=>{calls++;return original(...args);};
  const args=[v(0,2,0),v(4,4,4),20,10];
  visibility.planOrbit(...args);visibility.planOrbit(...args);
  assert.equal(calls,1);
  visibility.planOrbit(...args.slice(0,3),12);
  assert.equal(calls,2);
});

test('GPU row conversion keeps captured portraits upright',()=>{
  const source=new Uint8Array([1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16]);
  const target=new Uint8ClampedArray(16);
  copyFlippedRows(source,target,2,2);
  assert.deepEqual([...target],[9,10,11,12,13,14,15,16,1,2,3,4,5,6,7,8]);
});

test('asynchronous capture restores the renderer before waiting, and bounds in-flight work',async()=>{
  let resolveRead; const prior={name:'prior'};
  const renderer={domElement:{width:100,height:200},active:prior,
    getRenderTarget(){return this.active;},setRenderTarget(value){this.active=value;},
    copyFramebufferToTexture(){assert.equal(this.active,null);},render(){},
    readRenderTargetPixelsAsync(){return new Promise(resolve=>{resolveRead=resolve;});}};
  const capture=new AsyncFrameCapture(renderer,2,2);
  const pending=capture.capture(10,20,30,40);
  assert.equal(renderer.active,prior);
  assert.equal(await capture.capture(0,0,1,1),null);
  assert.deepEqual(capture.material.uniforms.crop.value.toArray(),[.1,.7,.3,.2]);
  let released=false;capture.target.addEventListener('dispose',()=>{released=true;});
  capture.dispose();assert.equal(released,false);
  resolveRead();assert.equal(await pending,null);assert.equal(released,true);
});

test('capture render failure also restores the previous target',async()=>{
  const prior={};
  const renderer={domElement:{width:100,height:200},active:prior,
    getRenderTarget(){return this.active;},setRenderTarget(value){this.active=value;},
    copyFramebufferToTexture(){},render(){throw new Error('lost context');}};
  const capture=new AsyncFrameCapture(renderer,2,2);
  await assert.rejects(capture.capture(0,0,100,200),/lost context/);
  assert.equal(renderer.active,prior);assert.equal(capture.busy,false);capture.dispose();
});

test('head reads update their ancestor chain without traversing sibling meshes',()=>{
  const root=new THREE.Group(),body=new THREE.Bone(),head=new THREE.Bone();
  const unrelated=new THREE.Group();root.add(body,unrelated);body.add(head);
  root.position.set(3,0,4);body.position.y=1;head.position.y=1;
  unrelated.updateMatrixWorld=()=>{throw new Error('unnecessary full hierarchy traversal');};
  const entity={root,headBone:head,headOffset:v(0,.1,0)};
  const result=CharacterEntity.prototype.getHeadWorldPosition.call(entity,v(0,0,0));
  assert.deepEqual(result.toArray(),[3,2.1,4]);
});

test('asset loading caps concurrency, yields, and preserves roster ordering',async()=>{
  let active=0,max=0,yields=0;
  const result=await loadAssetsIncrementally([3,1,2,0,4],async value=>{
    active++;max=Math.max(max,active);
    await new Promise(resolve=>setTimeout(resolve,value));active--;return value*2;
  },2,async()=>{yields++;});
  assert.deepEqual(result,[6,2,4,0,8]);assert.equal(max,2);assert.ok(yields>=3);
});
import { HaminaCountdownDisplay } from '../src/world/hamina/HaminaCountdownDisplay.js';

test('offscreen countdown skips canvas redraw and texture upload; visible time updates immediately',()=>{
  const timer=Object.create(HaminaCountdownDisplay.prototype);
  Object.assign(timer,{bounds:new THREE.Box3(v(-1,-1,10),v(1,1,12)),frustum:new THREE.Frustum(),
    viewProjection:new THREE.Matrix4(),lastTick:-1,frameCanvas:{},texture:{needsUpdate:false},
    context:{drawImage(){timer.draws++;}},draws:0,drawCountdown(){}});
  const camera=new THREE.PerspectiveCamera(60,1,.1,100);camera.lookAt(0,0,-10);camera.updateMatrixWorld();
  timer.update(false,camera);assert.equal(timer.draws,0);assert.equal(timer.texture.needsUpdate,false);
  timer.bounds.set(v(-1,-1,-12),v(1,1,-10));timer.update(false,camera);
  assert.equal(timer.draws,1);assert.equal(timer.texture.needsUpdate,true);
});
