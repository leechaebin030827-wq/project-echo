import { createVisitorAnalyticsHandler } from './tools/visitor-analytics.mjs';
import { cpSync } from 'node:fs';
import { createExhibitionSettingsHandler } from './tools/exhibition-settings.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

// Keep authoring/QA assets available in dev, but do not ship their large copies.
export function includeProductionAsset(relativePath) {
  const file = relativePath.split(path.sep).join('/');
  return !new Set([
    'models/Hamina.glb',
    'models/Hamina1018.optimized.glb',
    'models/LightCable.optimized.glb',
    'models/southafrica/security_5.runtime.glb',
  ]).has(file) && !/^models\/semantic\/character_(?:n|sa)\d+_face_ready\.glb$/.test(file)
    && !file.split('/').includes('.DS_Store');
}

export function relativePublicAsset(publicDir, source) {
  return path.relative(path.toNamespacedPath(publicDir), path.toNamespacedPath(source));
}

let resolvedConfig;

export default defineConfig({
  build: {
    copyPublicDir: false,
    rollupOptions: {
      input: {
        main: path.join(projectRoot, 'index.html'),
        analytics: path.join(projectRoot, 'visitor-analytics.html'),
        photoManager: path.join(projectRoot, 'manage-photos.html'),
        typographyTool: path.join(projectRoot, 'typography-tool.html'),
        filterTool: path.join(projectRoot, 'filter-tool.html'),
        webcamTool: path.join(projectRoot, 'webcam-tool.html'),
      },
    },
  },
  plugins: [{
    name: 'local-typography-settings',
    configureServer(server) {
      const handler = createExhibitionSettingsHandler(projectRoot, { saveProjectDefaults: true });
      const analyticsHandler = createVisitorAnalyticsHandler(projectRoot);
      server.middlewares.use(async (req, res, next) => {
        try {
          const pathname = new URL(req.url, 'http://localhost').pathname;
          if (!await analyticsHandler(req, res, pathname) && !await handler(req, res, pathname)) next();
        } catch (error) { next(error); }
      });
    },
  }, {
    name: 'production-assets',
    apply: 'build',
    configResolved(config) { resolvedConfig = config; },
    closeBundle() {
      const { root, publicDir, build } = resolvedConfig;
      cpSync(publicDir, path.resolve(root, build.outDir), {
        recursive: true,
        filter: (source) => includeProductionAsset(relativePublicAsset(publicDir, source)),
      });
    },
  }],
});
