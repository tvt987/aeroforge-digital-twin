import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import overviewDoc from '../../docs/01-project-overview.md?raw';
import userGuideDoc from '../../docs/02-user-guide.md?raw';
import techArchDoc from '../../docs/03-tech-architecture.md?raw';
import skillsDoc from '../../docs/04-engineering-skills.md?raw';
import type { Lang } from '../types/factory';
import { BookDocsIcon, CloseIcon, CopyIcon } from './Icons';

export interface ProjectDocTab {
  readonly id: string;
  readonly code: string;
  readonly filePath: string;
  readonly labelVi: string;
  readonly labelEn: string;
  readonly content: string;
}

export const PROJECT_DOC_TABS: readonly ProjectDocTab[] = [
  {
    id: 'overview',
    code: '01',
    filePath: 'docs/01-project-overview.md',
    labelVi: '01 Tổng Quan',
    labelEn: '01 Overview',
    content: overviewDoc,
  },
  {
    id: 'user-guide',
    code: '02',
    filePath: 'docs/02-user-guide.md',
    labelVi: '02 Hướng Dẫn',
    labelEn: '02 User Guide',
    content: userGuideDoc,
  },
  {
    id: 'tech-architecture',
    code: '03',
    filePath: 'docs/03-tech-architecture.md',
    labelVi: '03 Công Nghệ',
    labelEn: '03 Tech Stack',
    content: techArchDoc,
  },
  {
    id: 'engineering-skills',
    code: '04',
    filePath: 'docs/04-engineering-skills.md',
    labelVi: '04 Kỹ Năng',
    labelEn: '04 Skills',
    content: skillsDoc,
  },
] as const;

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string; slug: string }
  | { type: 'paragraph'; text: string }
  | { type: 'hr' }
  | { type: 'code'; lang: string; code: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] };

function slugifyHeading(text: string, index: number): string {
  const base = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base ? `doc-sec-${base}-${index}` : `doc-sec-${index}`;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

export function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;
  let headingCounter = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim() || 'text';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', lang, code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Headings (# .. ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      const text = headingMatch[2].trim();
      headingCounter += 1;
      blocks.push({
        type: 'heading',
        level,
        text,
        slug: slugifyHeading(text, headingCounter),
      });
      i += 1;
      continue;
    }

    // GFM Table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = splitTableRow(trimmed);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length) {
        const rowLine = lines[i].trim();
        if (!rowLine || !rowLine.includes('|')) break;
        rows.push(splitTableRow(rowLine));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        if (/^[-*]\s+/.test(cur)) {
          items.push(cur.replace(/^[-*]\s+/, '').trim());
          i += 1;
        } else if (cur && lines[i].startsWith('  ') && items.length > 0) {
          items[items.length - 1] = `${items[items.length - 1]} ${cur}`;
          i += 1;
        } else {
          break;
        }
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        if (/^\d+\.\s+/.test(cur)) {
          items.push(cur.replace(/^\d+\.\s+/, '').trim());
          i += 1;
        } else if (cur && lines[i].startsWith('  ') && items.length > 0) {
          items[items.length - 1] = `${items[items.length - 1]} ${cur}`;
          i += 1;
        } else {
          break;
        }
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph (join contiguous non-structural lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        !cur ||
        cur.startsWith('```') ||
        /^(#{1,4})\s+/.test(cur) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(cur) ||
        /^[-*]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur) ||
        (cur.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(cur);
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
    } else {
      i += 1;
    }
  }

  return blocks;
}

const INLINE_TOKEN_SOURCE =
  '(`[^`]+`|\\*\\*[^*]+\\*\\*|\\[[^\\]]+\\]\\((https?:\\/\\/[^\\s)]+)\\)|\\*[^*\\n]+\\*)';

export function renderInlineMarkdown(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const regex = new RegExp(INLINE_TOKEN_SOURCE, 'g');
  let lastIndex = 0;
  let tokenIdx = 0;

  let match: RegExpExecArray | null = regex.exec(text);
  while (match !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${tokenIdx++}`;

    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key}
          className="rounded-[3px] border border-[var(--border)] bg-[var(--bg-inset)] px-1.5 py-0.5 font-mono-tech text-[11.5px] font-medium text-[var(--cyan-bright)]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key} className="font-bold text-[var(--ink)]">
          {renderInlineMarkdown(token.slice(2, -2), `${key}-b`)}
        </strong>,
      );
    } else if (token.startsWith('[') && match[2]) {
      const labelEnd = token.indexOf('](');
      const label = labelEnd > 1 ? token.slice(1, labelEnd) : match[2];
      nodes.push(
        <a
          key={key}
          href={match[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-[var(--cobalt-bright)] underline decoration-[var(--cobalt-border)] underline-offset-2 hover:text-[var(--ink)]"
        >
          {label}
        </a>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={key} className="italic text-[var(--ink-secondary)]">
          {token.slice(1, -1)}
        </em>,
      );
    } else {
      nodes.push(token);
    }

    lastIndex = match.index + token.length;
    match = regex.exec(text);
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

export interface ProjectDocsDrawerProps {
  lang?: Lang;
  open?: boolean;
  onClose?: () => void;
  initialTabIndex?: number;
}

export function ProjectDocsDrawer({
  lang = 'en',
  open,
  onClose,
  initialTabIndex = 0,
}: ProjectDocsDrawerProps) {
  const isControlled = typeof open === 'boolean';
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = isControlled ? open : internalOpen;

  const [activeTabIdx, setActiveTabIdx] = useState<number>(initialTabIndex);
  const [copied, setCopied] = useState(false);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);

  const handleClose = useCallback(() => {
    if (isControlled) {
      onClose?.();
    } else {
      setInternalOpen(false);
    }
  }, [isControlled, onClose]);

  // Pause background 3D WebGL stage while Docs Reader is open (0% GPU burn!)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: isOpen } }),
    );
    return () => {
      if (isOpen) {
        window.dispatchEvent(
          new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: false } }),
        );
      }
    };
  }, [isOpen]);

  // Escape key closes drawer cleanly
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleClose]);

  const activeDoc = PROJECT_DOC_TABS[activeTabIdx] ?? PROJECT_DOC_TABS[0];

  const blocks = useMemo(
    () => parseMarkdownBlocks(activeDoc.content),
    [activeDoc.content],
  );

  const tocSections = useMemo(
    () =>
      blocks.filter(
        (b): b is Extract<MarkdownBlock, { type: 'heading' }> =>
          b.type === 'heading' && b.level === 2,
      ),
    [blocks],
  );

  const docStats = useMemo(() => {
    const bytes = new TextEncoder().encode(activeDoc.content).length;
    const lines = activeDoc.content.replace(/\r\n/g, '\n').split('\n').length;
    return { kb: (bytes / 1024).toFixed(1), lines };
  }, [activeDoc.content]);

  const handleSelectTab = useCallback((idx: number) => {
    setActiveTabIdx(idx);
    setCopied(false);
    if (scrollAreaRef.current) {
      scrollAreaRef.current.scrollTop = 0;
    }
  }, []);

  const handleJumpSection = useCallback((slug: string) => {
    const container = scrollAreaRef.current;
    if (!container) return;
    const target = container.querySelector<HTMLElement>(`#${slug}`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const handleCopyMarkdown = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(activeDoc.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  }, [activeDoc.content]);

  return (
    <Fragment>
      {!isControlled && (
        <button
          type="button"
          data-testid="project-docs-launcher"
          onClick={() => setInternalOpen(true)}
          aria-label={lang === 'vi' ? 'Mở Tài Liệu Dự Án' : 'Open Project Docs & Tech Architecture'}
          className="fixed bottom-4 right-4 z-40 inline-flex items-center gap-1.5 rounded-[5px] border border-[var(--cyan)]/70 bg-[var(--surface)] px-3 py-1.5 font-mono-tech text-[11px] font-bold text-[var(--cyan-bright)] shadow-lg transition-colors hover:border-[var(--cyan)] hover:bg-[var(--cyan-soft)] cursor-pointer no-print"
        >
          <BookDocsIcon className="h-3.5 w-3.5" />
          <span>{lang === 'vi' ? 'Tài Liệu Dự Án' : 'Docs & Tech'}</span>
        </button>
      )}

      {isOpen && (
        <div
          data-testid="project-docs-drawer"
          role="dialog"
          aria-modal="true"
          aria-labelledby="project-docs-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090c12]/80 p-2.5 sm:p-5 no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleClose();
          }}
        >
          <div className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-[6px] border border-[var(--border-strong)] border-t-[3px] border-t-[var(--cobalt)] bg-[var(--surface)] text-[var(--ink)] shadow-2xl">
            {/* Top Engineering Dossier Header */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-3 sm:px-5">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-[3px] border border-[var(--cobalt-border)] bg-[var(--cobalt-soft)] px-2 py-0.5 font-mono-tech text-[9.5px] font-bold uppercase tracking-wider text-[var(--cobalt-bright)]">
                    <BookDocsIcon className="h-3 w-3" />
                    {lang === 'vi' ? 'HỒ SƠ KỸ THUẬT' : 'ENGINEERING DOSSIER'}
                  </span>
                  <span className="rounded-[3px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono-tech text-[9.5px] font-semibold text-[var(--cyan-bright)]">
                    {activeDoc.filePath}
                  </span>
                  <span className="hidden rounded-[3px] border border-[var(--emerald)]/40 bg-[var(--emerald-soft)] px-1.5 py-0.5 font-mono-tech text-[9px] font-bold uppercase text-[var(--emerald-bright)] sm:inline-block">
                    3D WEBGL PAUSED · 0% GPU
                  </span>
                </div>
                <h2
                  id="project-docs-dialog-title"
                  className="font-display mt-1.5 truncate text-base font-bold tracking-tight text-[var(--ink)] sm:text-lg"
                >
                  {lang === 'vi'
                    ? 'AeroForge 3D Digital Twin — Tài Liệu Kiến Trúc & Hướng Dẫn'
                    : 'AeroForge 3D Digital Twin — Documentation & Tech Architecture'}
                </h2>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  data-testid="project-docs-copy-btn"
                  onClick={handleCopyMarkdown}
                  className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2.5 py-1.5 font-mono-tech text-[10px] font-bold text-[var(--ink-secondary)] transition-colors hover:border-[var(--cobalt)] hover:text-[var(--ink)] cursor-pointer"
                >
                  <CopyIcon className="h-3.5 w-3.5" />
                  <span>
                    {copied
                      ? lang === 'vi'
                        ? 'Đã Chép MD'
                        : 'Copied MD'
                      : lang === 'vi'
                        ? 'Chép Markdown'
                        : 'Copy Markdown'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="project-docs-close-btn"
                  onClick={handleClose}
                  aria-label={lang === 'vi' ? 'Đóng tài liệu' : 'Close documentation'}
                  className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 font-mono-tech text-[10px] font-bold text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink)] cursor-pointer"
                >
                  <CloseIcon className="h-4 w-4" />
                  <span className="hidden sm:inline">ESC</span>
                </button>
              </div>
            </div>

            {/* 4-Tab Standalone Markdown Selector Strip */}
            <div
              role="tablist"
              aria-label={lang === 'vi' ? 'Danh mục tài liệu dự án' : 'Project documentation sections'}
              className="grid shrink-0 grid-cols-2 gap-1.5 border-b border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-2 sm:grid-cols-4 sm:px-5"
            >
              {PROJECT_DOC_TABS.map((doc, idx) => {
                const active = idx === activeTabIdx;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`project-docs-tab-${idx}`}
                    onClick={() => handleSelectTab(idx)}
                    className={`flex flex-col items-start rounded-[4px] border px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--cobalt)] bg-[var(--cobalt)] text-[var(--on-cobalt)]'
                        : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--cobalt)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <span className="font-mono-tech text-[11px] font-bold leading-tight">
                      {doc.labelVi}
                    </span>
                    <span
                      className={`mt-0.5 font-mono-tech text-[9px] font-semibold uppercase tracking-wider ${
                        active ? 'text-[var(--on-cobalt)] opacity-85' : 'text-[var(--muted)]'
                      }`}
                    >
                      {doc.labelEn}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Main Body: Left Quick Section Jump + Right Pure-JSX Markdown Reader */}
            <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[224px_1fr]">
              {/* Desktop Left Section Jump Rail */}
              <aside className="hidden min-h-0 flex-col justify-between overflow-y-auto border-r border-[var(--border)] bg-[var(--bg-subtle)] p-3.5 md:flex">
                <div>
                  <span className="mb-2 block font-mono-tech text-[9.5px] font-bold uppercase tracking-widest text-[var(--muted)]">
                    {lang === 'vi' ? 'Mục Lục Nhanh' : 'Quick Section Jump'}
                  </span>
                  <nav className="space-y-1" aria-label="Document outline">
                    {tocSections.map((sec) => (
                      <button
                        key={sec.slug}
                        type="button"
                        onClick={() => handleJumpSection(sec.slug)}
                        className="block w-full rounded-[3px] border border-transparent px-2 py-1.5 text-left text-[11.5px] font-medium leading-snug text-[var(--ink-secondary)] transition-colors hover:border-[var(--border)] hover:bg-[var(--surface)] hover:text-[var(--cobalt-bright)] cursor-pointer"
                      >
                        {sec.text.replace(/`/g, '').replace(/\*\*/g, '')}
                      </button>
                    ))}
                  </nav>
                </div>

                <div className="mt-4 rounded-[4px] border border-[var(--border)] bg-[var(--surface)] p-2.5 font-mono-tech text-[10px]">
                  <div className="flex items-center justify-between text-[var(--muted)]">
                    <span>SOURCE</span>
                    <span className="font-bold text-[var(--ink)]">RAW .MD</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[var(--muted)]">
                    <span>SIZE</span>
                    <span className="font-bold text-[var(--cyan-bright)]">{docStats.kb} KB</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[var(--muted)]">
                    <span>LINES</span>
                    <span className="font-bold text-[var(--ink)]">{docStats.lines}</span>
                  </div>
                  <div className="mt-1.5 border-t border-[var(--border)] pt-1.5 text-[9px] font-bold uppercase text-[var(--emerald-bright)]">
                    PURE REACT JSX · ZERO XSS
                  </div>
                </div>
              </aside>

              {/* Scrollable Markdown Content Canvas */}
              <div
                ref={scrollAreaRef}
                data-testid="project-docs-content"
                className="min-h-0 overflow-y-auto bg-[var(--surface)] px-4 py-4 sm:px-7 sm:py-6"
              >
                {/* Compact Mobile Quick Section Jump Strip */}
                {tocSections.length > 0 && (
                  <div className="mb-4 flex flex-wrap gap-1.5 border-b border-[var(--border)] pb-3 md:hidden">
                    {tocSections.map((sec) => (
                      <button
                        key={sec.slug}
                        type="button"
                        onClick={() => handleJumpSection(sec.slug)}
                        className="rounded-[3px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-1 font-mono-tech text-[10px] font-semibold text-[var(--ink-secondary)] hover:border-[var(--cobalt)] hover:text-[var(--ink)] cursor-pointer"
                      >
                        {sec.text.replace(/`/g, '').replace(/\*\*/g, '')}
                      </button>
                    ))}
                  </div>
                )}

                <article className="mx-auto max-w-3xl space-y-3.5 text-[13.5px] leading-relaxed text-[var(--ink-secondary)]">
                  {blocks.map((block, bIdx) => {
                    const key = `${activeDoc.id}-b-${bIdx}`;
                    if (block.type === 'heading') {
                      if (block.level === 1) {
                        return (
                          <h1
                            key={key}
                            id={block.slug}
                            className="font-display border-b border-[var(--border-strong)] pb-2.5 text-xl font-bold tracking-tight text-[var(--ink)] sm:text-2xl"
                          >
                            {renderInlineMarkdown(block.text, key)}
                          </h1>
                        );
                      }
                      if (block.level === 2) {
                        return (
                          <h2
                            key={key}
                            id={block.slug}
                            className="font-display mt-6 flex items-center gap-2 border-l-[3px] border-[var(--cobalt)] pl-2.5 text-base font-bold tracking-tight text-[var(--ink)] sm:text-lg"
                          >
                            {renderInlineMarkdown(block.text, key)}
                          </h2>
                        );
                      }
                      if (block.level === 3) {
                        return (
                          <h3
                            key={key}
                            id={block.slug}
                            className="font-display mt-4 text-sm font-bold text-[var(--cobalt-bright)] sm:text-[15px]"
                          >
                            {renderInlineMarkdown(block.text, key)}
                          </h3>
                        );
                      }
                      return (
                        <h4
                          key={key}
                          id={block.slug}
                          className="font-mono-tech mt-3 text-xs font-bold uppercase tracking-wider text-[var(--ink)]"
                        >
                          {renderInlineMarkdown(block.text, key)}
                        </h4>
                      );
                    }

                    if (block.type === 'hr') {
                      return <hr key={key} className="my-5 border-t border-[var(--border)]" />;
                    }

                    if (block.type === 'paragraph') {
                      return (
                        <p key={key} className="text-[13.5px] leading-relaxed text-[var(--ink-secondary)]">
                          {renderInlineMarkdown(block.text, key)}
                        </p>
                      );
                    }

                    if (block.type === 'ul') {
                      return (
                        <ul key={key} className="list-disc space-y-1.5 pl-5 marker:text-[var(--cobalt)]">
                          {block.items.map((item, itemIdx) => (
                            <li key={`${key}-li-${itemIdx}`} className="pl-0.5">
                              {renderInlineMarkdown(item, `${key}-li-${itemIdx}`)}
                            </li>
                          ))}
                        </ul>
                      );
                    }

                    if (block.type === 'ol') {
                      return (
                        <ol
                          key={key}
                          className="list-decimal space-y-1.5 pl-5 marker:font-mono-tech marker:font-bold marker:text-[var(--cobalt-bright)]"
                        >
                          {block.items.map((item, itemIdx) => (
                            <li key={`${key}-oli-${itemIdx}`} className="pl-0.5">
                              {renderInlineMarkdown(item, `${key}-oli-${itemIdx}`)}
                            </li>
                          ))}
                        </ol>
                      );
                    }

                    if (block.type === 'code') {
                      return (
                        <div
                          key={key}
                          className="overflow-hidden rounded-[5px] border border-[var(--border-strong)] bg-[var(--bg-inset)]"
                        >
                          <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-1 font-mono-tech text-[9.5px] font-bold uppercase tracking-wider text-[var(--muted)]">
                            <span>{block.lang}</span>
                            <span>{activeDoc.filePath}</span>
                          </div>
                          <pre className="overflow-x-auto p-3.5 font-mono-tech text-[11.5px] leading-relaxed text-[var(--ink)]">
                            <code>{block.code}</code>
                          </pre>
                        </div>
                      );
                    }

                    if (block.type === 'table') {
                      return (
                        <div
                          key={key}
                          className="overflow-x-auto rounded-[5px] border border-[var(--border)] bg-[var(--bg-subtle)]"
                        >
                          <table className="w-full border-collapse text-left text-[12px]">
                            <thead>
                              <tr className="border-b border-[var(--border-strong)] bg-[var(--surface-elevated)]">
                                {block.headers.map((head, hIdx) => (
                                  <th
                                    key={`${key}-th-${hIdx}`}
                                    className="px-3 py-2 font-mono-tech text-[10.5px] font-bold uppercase tracking-wider text-[var(--cobalt-bright)]"
                                  >
                                    {renderInlineMarkdown(head, `${key}-th-${hIdx}`)}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--border)]">
                              {block.rows.map((row, rIdx) => (
                                <tr
                                  key={`${key}-tr-${rIdx}`}
                                  className="odd:bg-[var(--surface)] even:bg-[var(--bg-subtle)]"
                                >
                                  {block.headers.map((_, cIdx) => (
                                    <td
                                      key={`${key}-td-${rIdx}-${cIdx}`}
                                      className="px-3 py-2 align-top text-[12.5px] text-[var(--ink-secondary)]"
                                    >
                                      {renderInlineMarkdown(
                                        row[cIdx] ?? '',
                                        `${key}-td-${rIdx}-${cIdx}`,
                                      )}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      );
                    }

                    return null;
                  })}
                </article>
              </div>
            </div>
          </div>
        </div>
      )}
    </Fragment>
  );
}

export default ProjectDocsDrawer;
