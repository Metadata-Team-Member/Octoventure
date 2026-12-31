import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath } from 'node:url';
import { optimizeModelsPlugin } from './scripts/optimize-models.mjs';

// The production build is ONE self-contained file (play/index.html) so it can be
// opened by double-clicking it (file://) - no server and no npm needed.
export default defineConfig(({ command }) => ({
  base: './',
  plugins: [
    // Production builds embed losslessly meshopt-compressed copies of the models (sources untouched).
    ...(command === 'build' ? [optimizeModelsPlugin()] : []),
    viteSingleFile(),
  ],
  resolve: {
    alias: [
      // Every model loader gets the GLTFLoader that knows the bundled meshopt decoder.
      { find: /^three\/addons\/loaders\/GLTFLoader\.js$/, replacement: fileURLToPath(new URL('./src/world/gltfLoader.js', import.meta.url)) },
    ],
  },
  build: { outDir: 'play', emptyOutDir: true, target: 'es2020', chunkSizeWarningLimit: 4000 },
  server: { port: 5173 },
}));
