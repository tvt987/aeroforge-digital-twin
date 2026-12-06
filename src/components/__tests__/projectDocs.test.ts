import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseMarkdownBlocks, PROJECT_DOC_TABS, renderInlineMarkdown } from '../ProjectDocsDrawer';

const FORBIDDEN_EMOJI_OR_DINGBAT = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u;
const FORBIDDEN_HTML_INJECTION =
  /<\s*(script|iframe|object|embed|style|svg|img|link|meta)\b|javascript:|on(error|load|click|mouseover)\s*=/i;

describe('AeroForge 4-File Standalone Documentation Dossier & Pure-JSX Parser', () => {
  it('exposes exactly 4 standalone bilingual markdown docs with substantial factual content', () => {
    expect(PROJECT_DOC_TABS).toHaveLength(4);
    expect(PROJECT_DOC_TABS.map((t) => t.filePath)).toEqual([
      'docs/01-project-overview.md',
      'docs/02-user-guide.md',
      'docs/03-tech-architecture.md',
      'docs/04-engineering-skills.md',
    ]);

    for (const tab of PROJECT_DOC_TABS) {
      expect(tab.content.trim().length).toBeGreaterThan(2500);
      const diskPath = resolve(process.cwd(), tab.filePath);
      const diskContent = readFileSync(diskPath, 'utf8');
      expect(diskContent.replace(/\r\n/g, '\n')).toBe(tab.content.replace(/\r\n/g, '\n'));
    }
  });

  it('contains zero UI emojis, zero dingbats, and zero HTML/XSS injection vectors in all 4 docs', () => {
    for (const tab of PROJECT_DOC_TABS) {
      expect(FORBIDDEN_EMOJI_OR_DINGBAT.test(tab.content)).toBe(false);
      expect(FORBIDDEN_HTML_INJECTION.test(tab.content)).toBe(false);
    }
  });

  it('keeps ProjectDocsDrawer.tsx strictly free of dangerouslySetInnerHTML, innerHTML, eval, and emojis', () => {
    const componentSrc = readFileSync(
      resolve(process.cwd(), 'src/components/ProjectDocsDrawer.tsx'),
      'utf8',
    );
    expect(componentSrc).not.toMatch(/dangerouslySetInnerHTML/);
    expect(componentSrc).not.toMatch(/\.innerHTML\b/);
    expect(componentSrc).not.toMatch(/\beval\s*\(/);
    expect(FORBIDDEN_EMOJI_OR_DINGBAT.test(componentSrc)).toBe(false);
    expect(componentSrc).toContain('tvt:pause-bg-webgl');
  });

  it('grounds all 4 docs in real aeroforge-digital-twin architecture, Living World phases, and exact stack', () => {
    const [overview, guide, tech, skills] = PROJECT_DOC_TABS.map((t) => t.content);

    // 01 Overview
    expect(overview).toContain('KR-60');
    expect(overview).toContain('Living World');
    expect(overview).toContain('Lead Aerospace Quality Engineer');
    expect(overview).toContain('Robotics Calibration Technician');
    expect(overview).toContain('48,000,000 VND');

    // 02 User Guide
    expect(guide).toContain('01 Pre-Check');
    expect(guide).toContain('02 Machining');
    expect(guide).toContain('03 Laser QC');
    expect(guide).toContain('04 Sign-Off');
    expect(guide).toContain('FLIR');
    expect(guide).toContain('AGV A*');

    // 03 Tech Architecture
    expect(tech).toContain('React 19.2.0');
    expect(tech).toContain('Three.js 0.174.0');
    expect(tech).toContain('.NET 10.0');
    expect(tech).toContain('ZERO PointLights');
    expect(tech).toContain('StudioStageRuntime');
    expect(tech).toContain('OWASP Strict CSP');

    // 04 Engineering Skills
    expect(skills).toContain('Solution Architect');
    expect(skills).toContain('Barlow-Hunter');
    expect(skills).toContain('Golden-Section');
    expect(skills).toContain('TreatWarningsAsErrors=true');
  });

  it('parses headings, tables, fenced code blocks, and lists cleanly into typed blocks', () => {
    for (const tab of PROJECT_DOC_TABS) {
      const blocks = parseMarkdownBlocks(tab.content);
      const h1s = blocks.filter((b) => b.type === 'heading' && b.level === 1);
      const h2s = blocks.filter((b) => b.type === 'heading' && b.level === 2);
      const tables = blocks.filter((b) => b.type === 'table');

      expect(h1s.length).toBeGreaterThanOrEqual(1);
      expect(h2s.length).toBeGreaterThanOrEqual(4);
      expect(tables.length).toBeGreaterThanOrEqual(1);
    }

    const techBlocks = parseMarkdownBlocks(PROJECT_DOC_TABS[2].content);
    const codeBlocks = techBlocks.filter((b) => b.type === 'code');
    expect(codeBlocks.length).toBeGreaterThanOrEqual(2);
  });

  it('renders inline markdown recursively across all 4 docs cleanly without stateful regex loops', () => {
    for (const tab of PROJECT_DOC_TABS) {
      const blocks = parseMarkdownBlocks(tab.content);
      for (const block of blocks) {
        if (block.type === 'paragraph' || block.type === 'heading') {
          const rendered = renderInlineMarkdown(block.text, tab.id);
          expect(rendered.length).toBeGreaterThan(0);
        } else if (block.type === 'ul' || block.type === 'ol') {
          for (const item of block.items) {
            expect(renderInlineMarkdown(item, tab.id).length).toBeGreaterThan(0);
          }
        } else if (block.type === 'table') {
          for (const row of block.rows) {
            for (const cell of row) {
              expect(Array.isArray(renderInlineMarkdown(cell, tab.id))).toBe(true);
            }
          }
        }
      }
    }
  });
});
