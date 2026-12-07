// Distance to the actual cut-out, including its inset hairline and jaw edges.
// Canonical oval feathering alone cannot hide a jagged per-character boundary.
export function coverageDistances(alpha, width, height) {
  const result = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      result[i] = alpha[i] > 127 ? Math.min(x + 1, y + 1, width - x, height - y) : 0;
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      if (x) result[i] = Math.min(result[i], result[i - 1] + 1);
      if (y) result[i] = Math.min(result[i], result[i - width] + 1);
      if (x && y) result[i] = Math.min(result[i], result[i - width - 1] + Math.SQRT2);
      if (x + 1 < width && y) result[i] = Math.min(result[i], result[i - width + 1] + Math.SQRT2);
    }
  }
  for (let y = height - 1; y >= 0; y -= 1) {
    for (let x = width - 1; x >= 0; x -= 1) {
      const i = y * width + x;
      if (x + 1 < width) result[i] = Math.min(result[i], result[i + 1] + 1);
      if (y + 1 < height) result[i] = Math.min(result[i], result[i + width] + 1);
      if (x && y + 1 < height) result[i] = Math.min(result[i], result[i + width - 1] + Math.SQRT2);
      if (x + 1 < width && y + 1 < height) result[i] = Math.min(result[i], result[i + width + 1] + Math.SQRT2);
    }
  }
  return result;
}

export function createFaceCoverage(meshes, size = 768) {
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.fillStyle = '#fff';
  context.strokeStyle = '#fff';
  context.lineWidth = 1;
  for (const mesh of meshes) {
    const geometry = mesh.geometry;
    const uv = geometry.getAttribute('uv1');
    if (!uv) continue;
    const count = geometry.index?.count ?? uv.count;
    for (let offset = 0; offset < count; offset += 3) {
      context.beginPath();
      for (let corner = 0; corner < 3; corner += 1) {
        const i = geometry.index ? geometry.index.getX(offset + corner) : offset + corner;
        context[corner ? 'lineTo' : 'moveTo'](uv.getX(i) * size, uv.getY(i) * size);
      }
      context.closePath();
      context.fill();
      context.stroke();
    }
  }
  const pixels = context.getImageData(0, 0, size, size).data;
  const alpha = Uint8Array.from({ length: size * size }, (_, i) => pixels[i * 4 + 3]);
  return { size, distances: coverageDistances(alpha, size, size) };
}
