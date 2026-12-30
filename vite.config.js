import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  // found at the start, or choosing Ultra would reload the page the first time in `npm run dev`
  optimizeDeps: { include: ['three/addons/libs/meshopt_simplifier.module.js'] },
  build: { chunkSizeWarningLimit: 1500, assetsInlineLimit: 0 },
});
