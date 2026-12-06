import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const FORBIDDEN_EMOJI_OR_DINGBAT = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u;

describe('Wave 19A+C T=0 Lean Bundle, Preload Hygiene & Zero-Lag Runtime Guards', () => {
  it('configures modulePreload.resolveDependencies in vite.config.ts excluding heavy deferred chunks', () => {
    const viteCfg = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf8');
    expect(viteCfg).toContain('modulePreload');
    expect(viteCfg).toContain('resolveDependencies');
    expect(viteCfg).toContain('three-post');
    expect(viteCfg).toContain('project-docs');
    expect(viteCfg).toContain('workbench-deep');
    expect(viteCfg).toContain('shader-inspector');
    expect(viteCfg).toContain('export-dossier');

    // Ensure App.tsx eager modules (i18n, gcodeSequencerEngine) are NOT trapped in graphics-aaa!
    const graphicsBlockMatch = viteCfg.match(/return\s+'graphics-aaa'/);
    expect(graphicsBlockMatch).not.toBeNull();
    expect(viteCfg).not.toMatch(/\/src\/data\/i18n['"]\)\s*[\s\S]{0,160}return\s+'graphics-aaa'/);
    expect(viteCfg).not.toMatch(
      /\/src\/engines\/gcodeSequencerEngine['"]\)\s*[\s\S]{0,160}return\s+'graphics-aaa'/,
    );
  });

  it('keeps Three.js post-processing strictly dynamically imported and bypassed on SwiftShader', () => {
    const runtimeSrc = readFileSync(
      resolve(process.cwd(), 'src/graphics/studioStageRuntime.ts'),
      'utf8',
    );
    expect(runtimeSrc).not.toMatch(/^\s*import\s+.*EffectComposer/m);
    expect(runtimeSrc).not.toMatch(/^\s*import\s+.*UnrealBloomPass/m);
    expect(runtimeSrc).not.toMatch(/^\s*import\s+.*RenderPass/m);
    expect(runtimeSrc).not.toMatch(/^\s*import\s+.*OutputPass/m);
    expect(runtimeSrc).toContain("import('three/examples/jsm/postprocessing/EffectComposer.js')");
    expect(runtimeSrc).toContain("import('three/examples/jsm/postprocessing/UnrealBloomPass.js')");
    expect(runtimeSrc).toContain('shadowMapSize: 512');
    expect(runtimeSrc).toContain('enableBloom: false');
    expect(runtimeSrc).toContain('BasicShadowMap');
  });

  it('keeps App.tsx strictly lazy for 3D stage, below-fold labs, docs drawer, and export helpers with React transitions', () => {
    const appSrc = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(appSrc).toContain("lazy(() => import('./scene/FactoryTwinStage3D'))");
    expect(appSrc).toContain("lazy(() => import('./components/BelowFoldWorkbench'))");
    expect(appSrc).toContain("lazy(() => import('./components/EnterpriseLicenseModal'))");
    expect(appSrc).toContain("import('./components/ProjectDocsDrawer')");
    expect(appSrc).toContain("import('./utils/exportDossier')");
    expect(appSrc).toContain('startTransition');
    expect(appSrc).toContain('useDeferredValue');
    expect(appSrc).not.toMatch(/^\s*import\s+.*from\s+['"]three['"]/m);
    expect(appSrc).not.toMatch(/^\s*import\s+.*from\s+['"]\.\/graphics/m);
  });

  it('maintains zero UI emojis, zero backdrop-filter, and zero SAST violations across Wave 19 stage files', () => {
    const files = [
      'src/App.tsx',
      'src/scene/FactoryTwinStage3D.tsx',
      'src/graphics/studioStageRuntime.ts',
      'src/engines/factoryAudioFoley.ts',
      'src/engines/guidedTourDirector.ts',
    ];
    for (const rel of files) {
      const content = readFileSync(resolve(process.cwd(), rel), 'utf8');
      expect(FORBIDDEN_EMOJI_OR_DINGBAT.test(content), `Emoji found in ${rel}`).toBe(false);
      expect(content, `backdrop-filter found in ${rel}`).not.toMatch(/backdrop-blur|backdrop-filter/i);
      expect(content, `dangerouslySetInnerHTML found in ${rel}`).not.toMatch(/dangerouslySetInnerHTML/);
      expect(content, `eval found in ${rel}`).not.toMatch(/\beval\s*\(/);
    }
  });

  it('keeps built dist/index.html eager T=0 JS strictly lean (< 400 KB) with zero deferred preloads', () => {
    const distHtmlPath = resolve(process.cwd(), 'dist/index.html');
    if (!existsSync(distHtmlPath)) return;

    const html = readFileSync(distHtmlPath, 'utf8');
    const eagerJsRefs = [
      ...html.matchAll(/<script[^>]+src="([^"]+\.js)"/g),
      ...html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+\.js)"/g),
    ].map((m) => m[1]);

    expect(eagerJsRefs.length).toBeGreaterThanOrEqual(1);
    expect(eagerJsRefs.length).toBeLessThanOrEqual(3);

    let totalBytes = 0;
    for (const ref of eagerJsRefs) {
      expect(ref).not.toMatch(/three|graphics-aaa|project-docs|ProjectDocsDrawer|workbench-deep|shader-inspector/i);
      const cleanRel = ref.replace(/^\.\//, '');
      const fullPath = resolve(process.cwd(), 'dist', cleanRel);
      expect(existsSync(fullPath)).toBe(true);
      totalBytes += statSync(fullPath).size;
    }

    const totalKb = totalBytes / 1024;
    expect(totalKb).toBeLessThan(400);
  });
});
