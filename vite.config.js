import { cpSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

// Keep authoring/QA assets available in dev, but do not ship their large copies.
export function includeProductionAsset(relativePath) {
  const file = relativePath.split(path.sep).join('/');
  return !new Set([
    'models/Hamina.glb',
    'models/Hamina1018.optimized.glb',
    'models/LightCable.optimized.glb',
    'models/southafrica/security_5.runtime.glb',
  ]).has(file) && !/^models\/semantic\/character_n\d+_face_ready\.glb$/.test(file)
    && !file.split('/').includes('.DS_Store');
}

let resolvedConfig;

export default defineConfig({
  build: { copyPublicDir: false },
  plugins: [{
    name: 'production-assets',
    apply: 'build',
    configResolved(config) { resolvedConfig = config; },
    closeBundle() {
      const { root, publicDir, build } = resolvedConfig;
      cpSync(publicDir, path.resolve(root, build.outDir), {
        recursive: true,
        filter: (source) => includeProductionAsset(path.relative(publicDir, source)),
      });
    },
  }],
});
