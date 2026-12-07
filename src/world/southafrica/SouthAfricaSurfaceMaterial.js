import * as THREE from 'three';

// One continuous world-space field, with independently rotated/scaled samples.
// Albedo, roughness and normal maps share coordinates, derivatives and weights.
export function surfaceFootprint(x, y) {
  const sx=x-y*.57735026919, sy=y*1.15470053838;
  const ix=Math.floor(sx), iy=Math.floor(sy), fx=sx-ix, fy=sy-iy;
  const upper=fx+fy>1;
  const vertices=upper?[[ix+1,iy+1],[ix,iy+1],[ix+1,iy]]:[[ix,iy],[ix+1,iy],[ix,iy+1]];
  const bary=upper?[fx+fy-1,1-fx,1-fy]:[1-fx-fy,fx,fy];
  const weights=bary.map(value=>Math.max(0,value)**2),sum=weights.reduce((a,b)=>a+b,0);
  return vertices.map((vertex,i)=>({vertex,weight:weights[i]/sum}));
}

const SURFACE_GLSL = `
  varying vec3 vTriPosition;
  varying vec3 vTriNormal;
  uniform float triplanarScale;
  uniform float triDetailStrength;
  uniform float triMacroStrength;
  uniform vec3 triColorMean;
  uniform float triSaturation;
  uniform vec3 triTint;
  uniform float triTerrainRelief;
  uniform sampler2D triRoughnessMap;
  uniform sampler2D triNormalMap;
  struct CT2Footprint { vec2 uv0; vec2 uv1; vec2 uv2; vec3 weights; vec2 dx; vec2 dy; mat2 r0; mat2 r1; mat2 r2; mat2 warp; };
  vec2 ct2Hash(vec2 p) {
    return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453);
  }
  mat2 ct2Basis(vec2 cell) {
    vec2 random=ct2Hash(cell+vec2(17.3,91.7));
    float angle=random.x*6.28318530718;
    float c=cos(angle),s=sin(angle);
    return mat2(c,s,-s,c)*mix(.82,1.18,random.y);
  }
  CT2Footprint ct2Footprint(vec2 uv,vec2 dx,vec2 dy) {
    // A smooth, gentle domain warp prevents the sampling lattice from reading
    // as a regular floor pattern. It is stable while the camera moves.
    vec2 phase=vec2(uv.y*.31+sin(uv.x*.17),uv.x*.27+sin(uv.y*.13));
    vec2 slope=.28*cos(phase);
    mat2 warp=mat2(1.0+slope.x*cos(uv.x*.17)*.17,slope.y*.27,
      slope.x*.31,1.0+slope.y*cos(uv.y*.13)*.13);
    uv+=.28*sin(phase);
    vec2 skew=mat2(1.0,0.0,-.57735026919,1.15470053838)*uv;
    vec2 cell=floor(skew), f=fract(skew);
    vec2 a,b,c; vec3 w;
    if(f.x+f.y>1.0) {
      a=cell+vec2(1.0); b=cell+vec2(0.0,1.0); c=cell+vec2(1.0,0.0);
      w=vec3(f.x+f.y-1.0,1.0-f.x,1.0-f.y);
    } else {
      a=cell; b=cell+vec2(1.0,0.0); c=cell+vec2(0.0,1.0);
      w=vec3(1.0-f.x-f.y,f.x,f.y);
    }
    w=pow(max(w,vec3(0.0)),vec3(2.0));w/=max(dot(w,vec3(1.0)),.00001);
    CT2Footprint result;
    result.r0=ct2Basis(a);result.r1=ct2Basis(b);result.r2=ct2Basis(c);
    result.uv0=result.r0*uv+ct2Hash(a);result.uv1=result.r1*uv+ct2Hash(b);result.uv2=result.r2*uv+ct2Hash(c);
    result.weights=w;result.dx=warp*dx;result.dy=warp*dy;result.warp=warp;
    return result;
  }
  vec4 ct2Sample(sampler2D atlas,CT2Footprint footprint) {
    // Derivatives come from unwrapped world UVs. Hash/cell discontinuities must
    // not select a coarse mip level and draw rectangular patches at cell edges.
    return textureGrad(atlas,footprint.uv0,footprint.r0*footprint.dx,footprint.r0*footprint.dy)*footprint.weights.x
      +textureGrad(atlas,footprint.uv1,footprint.r1*footprint.dx,footprint.r1*footprint.dy)*footprint.weights.y
      +textureGrad(atlas,footprint.uv2,footprint.r2*footprint.dx,footprint.r2*footprint.dy)*footprint.weights.z;
  }
  vec3 ct2Albedo(sampler2D atlas,CT2Footprint footprint) {
    vec3 color=ct2Sample(atlas,footprint).rgb;
    // Do not amplify contrast according to lattice weights: that makes the
    // blend cells visible. Fade unresolved distant detail into the map mean.
    float distant=smoothstep(.15,.8,max(length(footprint.dx),length(footprint.dy)));
    return mix(color,triColorMean,distant);
  }
  vec2 ct2NormalAt(sampler2D atlas,vec2 uv,vec2 dx,vec2 dy,mat2 basis) {
    vec3 n=textureGrad(atlas,uv,basis*dx,basis*dy).xyz*2.0-1.0;
    return transpose(basis)*(n.xy/max(n.z,.35));
  }
  vec2 ct2NormalGradient(sampler2D atlas,CT2Footprint f) {
    return transpose(f.warp)*(ct2NormalAt(atlas,f.uv0,f.dx,f.dy,f.r0)*f.weights.x
      +ct2NormalAt(atlas,f.uv1,f.dx,f.dy,f.r1)*f.weights.y
      +ct2NormalAt(atlas,f.uv2,f.dx,f.dy,f.r2)*f.weights.z);
  }
  float ct2Noise(vec2 p) {
    vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
    float a=ct2Hash(i).x,b=ct2Hash(i+vec2(1.0,0.0)).x;
    float c=ct2Hash(i+vec2(0.0,1.0)).x,d=ct2Hash(i+vec2(1.0)).x;
    return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
  }
  float ct2Macro(vec2 p) {
    return .57*ct2Noise(p)+.29*ct2Noise(p*2.07+17.3)+.14*ct2Noise(p*4.13-9.2);
  }
`;

export function createSouthAfricaSurfaceMaterial(name,map,tileSize,channels,{
  mean=[.355795,.263871,.168731],detailStrength=.3,macroStrength=.12,roughness=.96,depthBias=0,
  saturation=1,tint=[1,1,1],terrainRelief=false,
}={}) {
  const material=new THREE.MeshStandardMaterial({map,roughness,metalness:0});
  material.name=`CT2Triplanar-${name}`;
  material.userData.triplanarTileSize=tileSize;
  material.userData.continuousWorldSurface=true;
  material.polygonOffset=depthBias!==0;material.polygonOffsetFactor=depthBias;material.polygonOffsetUnits=depthBias;
  material.customProgramCacheKey=()=> 'ct2-world-stochastic-pbr-v6-rotated';
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{
      triplanarScale:{value:1/tileSize},triDetailStrength:{value:detailStrength},triMacroStrength:{value:macroStrength},
      triColorMean:{value:new THREE.Vector3(...mean)},triRoughnessMap:{value:channels.roughness},triNormalMap:{value:channels.normal},
      triSaturation:{value:saturation},triTint:{value:new THREE.Vector3(...tint)},
      triTerrainRelief:{value:terrainRelief ? 1 : 0},
    });
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nvarying vec3 vTriPosition;\nvarying vec3 vTriNormal;')
      .replace('#include <defaultnormal_vertex>',`#include <defaultnormal_vertex>
        vTriNormal=normalize(inverseTransformDirection(transformedNormal,viewMatrix));
      `)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vec4 triPosition=vec4(transformed,1.0);
        #ifdef USE_BATCHING
          triPosition=batchingMatrix*triPosition;
        #endif
        #ifdef USE_INSTANCING
          triPosition=instanceMatrix*triPosition;
        #endif
        vTriPosition=(modelMatrix*triPosition).xyz;
      `);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\n'+SURFACE_GLSL)
      .replace('#include <map_fragment>',`
        vec3 triSurfaceNormal=normalize(vTriNormal);
        vec3 triWeight=pow(abs(triSurfaceNormal),vec3(4.0));
        triWeight/=max(dot(triWeight,vec3(1.0)),.00001);
        vec3 triCoord=vTriPosition*triplanarScale;
        // Derivatives must be evaluated before the per-fragment plane branch.
        vec3 triCoordDx=dFdx(triCoord),triCoordDy=dFdy(triCoord);
        bool triHorizontal=triWeight.y>.995;
        float triFootprintMetres=max(length(dFdx(vTriPosition)),length(dFdy(vTriPosition)));
        CT2Footprint triY=ct2Footprint(triCoord.xz,triCoordDx.xz,triCoordDy.xz);
        CT2Footprint triX;CT2Footprint triZ;
        vec3 triColor=ct2Albedo(map,triY);
        if(!triHorizontal) {
          triX=ct2Footprint(triCoord.zy,triCoordDx.zy,triCoordDy.zy);triZ=ct2Footprint(triCoord.xy,triCoordDx.xy,triCoordDy.xy);
          triColor=ct2Albedo(map,triX)*triWeight.x+triColor*triWeight.y+ct2Albedo(map,triZ)*triWeight.z;
        }
        float triMacroValue=ct2Macro(vTriPosition.xz*.035)-.5;
        triColor*=1.0+triMacroValue*triMacroStrength;
        float triLuminance=dot(triColor,vec3(.2126,.7152,.0722));
        triColor=max(vec3(0.0),mix(vec3(triLuminance),triColor,triSaturation))*triTint;
        if(triTerrainRelief>.5 && vTriPosition.y>8.0) {
          float upland=smoothstep(12.0,100.0,vTriPosition.y);
          float rock=smoothstep(.07,.28,1.0-abs(triSurfaceNormal.y))*smoothstep(8.0,45.0,vTriPosition.y);
          float scrub=smoothstep(.38,.72,ct2Macro(vTriPosition.xz*.012));
          float landLuma=dot(triColor,vec3(.2126,.7152,.0722));
          // Weathered stone on exposed slopes; quieter olive soil between ridges.
          vec3 scrubSoil=mix(triColor,landLuma*vec3(.84,.94,.69),scrub*.66);
          triColor=mix(triColor,scrubSoil,upland);
          triColor=mix(triColor,landLuma*vec3(1.07,1.04,.95),rock*.85);
        }
        diffuseColor*=vec4(triColor,1.0);
      `)
      .replace('#include <roughnessmap_fragment>',`
        float roughFade=1.0-smoothstep(.15,1.2,triFootprintMetres);
        float roughAtlas=.82;
        if(roughFade>.001) {
          float roughDetail=ct2Sample(triRoughnessMap,triY).g;
          if(!triHorizontal) roughDetail=ct2Sample(triRoughnessMap,triX).g*triWeight.x+roughDetail*triWeight.y+ct2Sample(triRoughnessMap,triZ).g*triWeight.z;
          roughAtlas=mix(.82,roughDetail,roughFade);
        }
        float roughnessFactor=clamp(roughness*mix(.74,1.0,roughAtlas)+triMacroValue*.035,.55,1.0);
      `)
      .replace('#include <normal_fragment_maps>',`
        float detailFade=1.0-smoothstep(.06,.65,triFootprintMetres);
        vec3 triGradient=vec3(0.0);
        if(detailFade>.001) {
          vec2 ny=ct2NormalGradient(triNormalMap,triY);
          triGradient=vec3(ny.x,0.0,ny.y);
          if(!triHorizontal) {
            vec2 nx=ct2NormalGradient(triNormalMap,triX);
            vec2 nz=ct2NormalGradient(triNormalMap,triZ);
            triGradient=vec3(0.0,nx.y,nx.x)*triWeight.x
              +triGradient*triWeight.y+vec3(nz.x,nz.y,0.0)*triWeight.z;
          }
          triGradient-=triSurfaceNormal*dot(triSurfaceNormal,triGradient);
        }
        normal=normalize(mat3(viewMatrix)*normalize(triSurfaceNormal+triGradient*triDetailStrength*detailFade));
      `);
  };
  return material;
}
