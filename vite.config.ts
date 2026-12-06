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
          // Field-Hardening Rule 5: Normalize Windows backslashes before matching!
          const n = id.split('\\').join('/');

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
            n.includes('/src/data/i18n') ||
            n.includes('/src/engines/gcodeSequencerEngine') ||
            n.includes('/src/utils/exportDossier')
          ) {
            return 'graphics-aaa';
          }
          if (n.includes('/src/tools/')) {
            return 'shader-inspector';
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
            n.includes('/src/engines/vietQr')
          ) {
            return 'workbench-deep';
          }
          return undefined;
        },
      },
    },
  },
});
