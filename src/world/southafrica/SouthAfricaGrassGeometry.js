import * as THREE from 'three';

// Tapered, curved straw blades replace the upright rectangular grass cards.
export function createDryGrassGeometry(bladeCount = 3, bend = .1) {
  const positions=[],colors=[],indices=[];
  const base=new THREE.Color('#c5a34e'),tip=new THREE.Color('#f3dc91');
  for(let blade=0;blade<bladeCount;blade++) {
    const angle=blade*2.399963,along=new THREE.Vector3(Math.sin(angle),0,Math.cos(angle));
    const across=new THREE.Vector3(Math.cos(angle),0,-Math.sin(angle));
    const offset=positions.length/3,height=[.4,.48,.36][blade % 3] * (bladeCount > 3 ? .65 + (blade * .371 % .55) : 1);
    const curve=bend*(.35 + (blade * .618 % .8));
    for(let segment=0;segment<3;segment++) {
      const t=segment/3,width=.012*(1-t)*[1,.8,.9][blade % 3];
      const color=base.clone().lerp(tip,t);
      for(const side of [-1,1]) {
        const point=along.clone().multiplyScalar(curve*t*t).addScaledVector(across,width*side);
        positions.push(point.x,height*t,point.z);colors.push(color.r,color.g,color.b);
      }
    }
    positions.push(along.x*curve,height,along.z*curve);colors.push(tip.r,tip.g,tip.b);
    for(let segment=0;segment<2;segment++) {
      const a=offset+segment*2;indices.push(a,a+1,a+2,a+1,a+3,a+2);
    }
    indices.push(offset+4,offset+5,offset+6);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();
  return geometry;
}
