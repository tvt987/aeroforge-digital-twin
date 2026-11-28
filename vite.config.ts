import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  build: {
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) {
            return 'three';
          }
          if (
            id.includes('node_modules/react/') ||
            id.includes('node_modules/react-dom/') ||
            id.includes('node_modules/scheduler/')
          ) {
            return 'react';
          }
          if (
            (id.includes('/src/engines/') || id.includes('\\src\\engines\\')) &&
            !id.includes('vietQr') &&
            !id.includes('spcQualityEngine') &&
            !id.includes('lineBalancingEngine') &&
            !id.includes('reliabilityEnergyEngine') &&
            !id.includes('factoryLiveSimulation')
          ) {
            return 'engines';
          }
          return undefined;
        },
      },
    },
  },
});
