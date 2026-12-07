import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { surfaceFootprint,createSouthAfricaSurfaceMaterial } from '../src/world/southafrica/SouthAfricaSurfaceMaterial.js';
import { createDryGrassGeometry } from '../src/world/southafrica/SouthAfricaGrassGeometry.js';

const field=(x,y)=>surfaceFootprint(x,y).reduce((sum,{vertex:[i,j],weight})=>sum+weight*Math.sin(i*.731+j*1.217),0);
const unskew=(sx,sy)=>{const y=sy/1.15470053838;return [sx+y*.57735026919,y];};

test('stochastic surface weights are normalized on both sides of the lattice',()=>{
  for(let i=-100;i<100;i++) {
    const weights=surfaceFootprint(i*.173,i*.319+.371);
    assert.ok(weights.every(item=>item.weight>=0));
    assert.ok(Math.abs(weights.reduce((sum,item)=>sum+item.weight,0)-1)<1e-12);
  }
});

test('stochastic colors remain continuous across cell and diagonal boundaries',()=>{
  const eps=1e-8;
  for(const [sx,sy,dx,dy] of [[2,.37,1,0],[-3,-.26,1,0],[.61,.39,1,0],[1.24,-.24,0,1]]) {
    const left=unskew(sx-dx*eps,sy-dy*eps),right=unskew(sx+dx*eps,sy+dy*eps);
    assert.ok(Math.abs(field(...left)-field(...right))<1e-6);
  }
});

test('adjacent instances sample the exact same physical texture field at a shared point',()=>{
  const a=new THREE.Vector3(10,0,6).applyMatrix4(new THREE.Matrix4().makeTranslation(0,0,0));
  const b=new THREE.Vector3(0,0,6).applyMatrix4(new THREE.Matrix4().makeTranslation(10,0,0));
  assert.deepEqual(surfaceFootprint(a.x/6.5,a.z/6.5),surfaceFootprint(b.x/6.5,b.z/6.5));
});

test('surface material binds matching PBR maps and uses explicit gradients for sampling',()=>{
  const map=new THREE.Texture(),normal=new THREE.Texture(),roughness=new THREE.Texture();
  const material=createSouthAfricaSurfaceMaterial('Test',map,6.5,{normal,roughness},{depthBias:1});
  const shader={uniforms:{},vertexShader:'#include <common>\n#include <defaultnormal_vertex>\n#include <begin_vertex>',fragmentShader:'#include <common>\n#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>'};
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.triNormalMap.value,normal);
  assert.equal(shader.uniforms.triRoughnessMap.value,roughness);
  assert.equal(shader.uniforms.triplanarScale.value,1/6.5);
  assert.ok(shader.fragmentShader.includes('textureGrad('));
  assert.ok(shader.vertexShader.includes('instanceMatrix*triPosition'));
  assert.ok(shader.vertexShader.includes('inverseTransformDirection'));
  assert.equal(material.polygonOffset,true);
});

test('dry grass has curved tapered tips and finite smooth normals',()=>{
  const geometry=createDryGrassGeometry(),p=geometry.getAttribute('position'),n=geometry.getAttribute('normal');
  assert.equal(p.count,21);assert.ok(geometry.boundingBox.max.y<.5);
  for(const value of n.array)assert.ok(Number.isFinite(value));
  for(let i=0;i<3;i++)assert.ok(p.getY(i*7+6)>p.getY(i*7+4));
});
