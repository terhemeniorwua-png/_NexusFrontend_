'use client';

import Link from 'next/link';
import ReactMarkdown from 'react-markdown';
import type { Components } from 'react-markdown';

// [project:81dc204f-...] style source markers produced by the AI service.
const CITE = /\[([a-z][a-z_]*):([0-9a-f][0-9a-f-]{7,})\]/gi;

// Edit to match the detail routes that exist in this app (see `ls app/app`).
// A type missing from this map renders as a plain, non-clickable chip.
const CITE_ROUTES: Record<string, (id: string) => string> = {
  project: (id) => `/app/projects/${id}`,
};

const CHIP =
  'mx-0.5 inline-flex items-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-0.5 text-xs font-medium text-[var(--color-text-muted)] no-underline';
const GUIDE_CHIP =
  'mx-0.5 inline-flex items-center rounded-full border border-[var(--color-primary)]/30 bg-[var(--color-primary-soft)] px-2 py-0.5 text-xs font-medium text-[var(--color-primary)] no-underline';

type Reference = { id: string; type: string; title: string };

function referenceLabel(type: string, id: string, references?: Reference[]): string {
  const ref = references?.find((r) => r.id === id && r.type.toLowerCase() === type.toLowerCase());
  if (type.toLowerCase() === 'guide') {
    const title = ref?.title?.trim() || id;
    return `Guide: ${title}`;
  }
  if (ref?.title?.trim()) return ref.title;
  const t = type.toLowerCase();
  return `${t.charAt(0).toUpperCase()}${t.slice(1)} · ${id.slice(0, 4)}`;
}

function toMarkdown(content: string, references?: Reference[]): string {
  return content.replace(CITE, (_m, type: string, id: string) => {
    const t = type.toLowerCase();
    const label = referenceLabel(t, id, references);
    const safeLabel = label.replace(/[\[\]]/g, '');
    return `[${safeLabel}](#cite-${t}-${id})`;
  });
}

function makeComponents(references?: Reference[]): Components {
  return {
    a({ href, children }) {
      if (href?.startsWith('#cite-')) {
        const rest = href.slice('#cite-'.length);
        const i = rest.indexOf('-');
        const type = i >= 0 ? rest.slice(0, i) : rest;
        const id = i >= 0 ? rest.slice(i + 1) : '';
        if (type === 'guide') {
          return <span className={GUIDE_CHIP}>{children}</span>;
        }
        const target = CITE_ROUTES[type]?.(id);
        return target ? (
          <Link href={target} className={`${CHIP} hover:underline`}>
            {children}
          </Link>
        ) : (
          <span className={CHIP}>{children}</span>
        );
      }
      return (
        <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium underline">
          {children}
        </a>
      );
    },
    p: ({ children }) => <p className="leading-relaxed">{children}</p>,
    strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
    ul: ({ children }) => <ul className="list-disc space-y-1 pl-5">{children}</ul>,
    ol: ({ children }) => <ol className="list-decimal space-y-1 pl-5">{children}</ol>,
    h1: ({ children }) => <p className="font-semibold">{children}</p>,
    h2: ({ children }) => <p className="font-semibold">{children}</p>,
    h3: ({ children }) => <p className="font-semibold">{children}</p>,
    code: ({ children }) => (
      <code className="rounded bg-[var(--color-surface)] px-1 py-0.5 text-[0.85em]">{children}</code>
    ),
    pre: ({ children }) => (
      <pre className="overflow-x-auto rounded border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-sm">
        {children}
      </pre>
    ),
    blockquote: ({ children }) => (
      <blockquote className="border-l-2 border-[var(--color-border)] pl-3 text-[var(--color-text-muted)]">
        {children}
      </blockquote>
    ),
  };
}

export function AiMessage({ content, references }: { content: string; references?: Reference[] }) {
  return (
    <div className="space-y-2 break-words">
      <ReactMarkdown components={makeComponents(references)}>{toMarkdown(content, references)}</ReactMarkdown>
    </div>
  );
}
