import * as THREE from 'three';

export const SOUTH_AFRICA_FLAG_SIZE = Object.freeze({ poleHeight: 12, width: 4.8, height: 3.2, top: 11.5 });

// Six-colour 3:2 national flag. Its pattern is authored, never inferred by AI.
// South African Constitution, Schedule 1 (see project asset notes).
export function createSouthAfricaFlag() {
  const canvas = document.createElement('canvas'); canvas.width = 1536; canvas.height = 1024;
  const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  const polygon = (color, points) => {
    ctx.fillStyle = color; ctx.beginPath(); points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.fill();
  };
  ctx.fillStyle = '#de3831'; ctx.fillRect(0, 0, w, h / 2);
  ctx.fillStyle = '#002395'; ctx.fillRect(0, h / 2, w, h / 2);
  polygon('#000000', [[0, 0], [w / 2, h / 2], [0, h]]);
  const drawY = (color, width) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'miter';
    ctx.beginPath(); ctx.moveTo(-w * .1, -h * .1); ctx.lineTo(w / 2, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-w * .1, h * 1.1); ctx.lineTo(w / 2, h / 2); ctx.stroke();
  };
  drawY('#ffffff', h / 3); drawY('#007a4d', h / 5);
  const slope = h / w, normal = Math.sqrt(1 + slope * slope);
  const triangle = (color, inset) => {
    const intercept = inset * normal;
    polygon(color, [[0, intercept], [(h / 2 - intercept) / slope, h / 2], [0, h - intercept]]);
  };
  triangle('#ffb612', h / 10); triangle('#000000', h / 6);
  // Very restrained woven texture; preserve the six colours and their geometry.
  ctx.fillStyle = 'rgba(255,255,255,.025)';
  for (let x = 0; x < w; x += 4) ctx.fillRect(x, 0, 1, h);
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const material = new THREE.MeshStandardMaterial({ map, roughness: .91, metalness: 0, side: THREE.DoubleSide });
  const clock = { value: 0 };
  material.onBeforeCompile = shader => {
    shader.uniforms.flagTime = clock;
    shader.vertexShader = 'uniform float flagTime;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', `
      #include <beginnormal_vertex>
      float u = clamp((position.x - 0.08) / 3.9, 0.0, 1.0);
      float a = position.x * 2.3 - flagTime * 2.1;
      float b = position.x * 5.1 + position.y * 1.8 - flagTime * 3.2;
      float wave = .15 * sin(a) + .055 * sin(b);
      float dzdx = wave / 3.9 + u * (.345 * cos(a) + .2805 * cos(b));
      float dzdy = u * .099 * cos(b);
      objectNormal = normalize(vec3(-dzdx, -dzdy, 1.0));
    `).replace('#include <begin_vertex>', `
      #include <begin_vertex>
      transformed.z += u * wave;
      transformed.y -= .16 * u * u;
    `);
  };
  material.customProgramCacheKey = () => 'ct2-flag-woven-v1';
  const geometry = new THREE.PlaneGeometry(3.9, 2.6, 48, 24); geometry.translate(2.03, 5.15, 0);
  geometry.computeBoundingBox(); geometry.boundingBox.expandByScalar(.3);
  geometry.computeBoundingSphere(); geometry.boundingSphere.radius += .3;
  const mesh = new THREE.Mesh(geometry, material); mesh.name = 'SouthAfricaFlagCloth';
  const clothScale = SOUTH_AFRICA_FLAG_SIZE.width / 3.9;
  mesh.scale.setScalar(clothScale);
  mesh.position.y = SOUTH_AFRICA_FLAG_SIZE.top - 6.45 * clothScale;
  mesh.userData.ignoreCamera = true;
  return { mesh, update: time => { clock.value = time; } };
}
