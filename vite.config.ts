import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Wave 19A T=0 Lean Bundle Hardening Policy:
 * Excludes 3D engine chunks, post-processing, documentation drawer, shader inspector,
 * export utilities, and below-the-fold SCADA labs from eager T=0 modulepreload!
 */
const DEFERRED_PRELOAD_CHUNK_PATTERN =
  /(?:^|\/)(?:three|three-post|graphics-aaa|project-docs|ProjectDocsDrawer|workbench-deep|shader-inspector|export-dossier)(?:[-.]|$)/i;

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 600,
    modulePreload: {
      polyfill: true,
      resolveDependencies: (_filename, deps) =>
        deps.filter((dep) => !DEFERRED_PRELOAD_CHUNK_PATTERN.test(dep)),
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Field-Hardening Rule 5: Normalize Windows backslashes before matching!
          const n = id.split('\\').join('/');

          if (
            n.includes('node_modules/three/examples/jsm/postprocessing/') ||
            n.includes('node_modules/three/examples/jsm/shaders/')
          ) {
            return 'three-post';
          }
          if (n.includes('node_modules/three')) {
            return 'three';
          }
          if (
            n.includes('node_modules/react/') ||
            n.includes('node_modules/react-dom/') ||
            n.includes('node_modules/scheduler/')
          ) {
            return 'react';
          }
          if (
            n.includes('/src/graphics/') ||
            n.includes('/src/scene/') ||
            n.includes('/src/engines/factoryLiveSimulation') ||
            n.includes('/src/engines/livingActivityDirector') ||
            n.includes('/src/engines/factoryAudioFoley') ||
            n.includes('/src/engines/guidedTourDirector')
          ) {
            return 'graphics-aaa';
          }
          if (n.includes('/src/tools/')) {
            return 'shader-inspector';
          }
          if (n.includes('/src/components/ProjectDocsDrawer') || n.includes('/docs/')) {
            return 'project-docs';
          }
          if (n.includes('/src/utils/exportDossier')) {
            return 'export-dossier';
          }
          if (
            n.includes('/src/components/BelowFoldWorkbench') ||
            n.includes('/src/components/GCodeSequencerPanel') ||
            n.includes('/src/components/PredictiveMaintenanceLab') ||
            n.includes('/src/components/EnergyCarbonPanel') ||
            n.includes('/src/components/SpcQualityLab') ||
            n.includes('/src/components/LineBalancingPanel') ||
            n.includes('/src/components/ReliabilityEnergyLab') ||
            n.includes('/src/components/ShiftPrintDossier') ||
            n.includes('/src/components/EnterpriseLicenseModal') ||
            n.includes('/src/components/VietQrDisplay') ||
            n.includes('/src/components/QrSvg') ||
            n.includes('/src/engines/spcQualityEngine') ||
            n.includes('/src/engines/lineBalancingEngine') ||
            n.includes('/src/engines/reliabilityEnergyEngine') ||
            n.includes('/src/engines/vietQr') ||
            n.includes('node_modules/qrcode')
          ) {
            return 'workbench-deep';
          }
          return undefined;
        },
      },
    },
  },
});
