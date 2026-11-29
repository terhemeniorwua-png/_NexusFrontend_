'use client';

import Link from 'next/link';
import {
  TASK_WORKSPACE_SECTION_LABELS,
  type TaskWorkspaceSection,
} from '@/lib/project-type';

export type WorkspaceSection = TaskWorkspaceSection;

export function TaskWorkspaceSidebar({
  active,
  onSelect,
  projectId,
  projectName,
  sections,
}: {
  active: WorkspaceSection;
  onSelect: (section: WorkspaceSection) => void;
  projectId: string;
  projectName?: string;
  sections: readonly WorkspaceSection[];
}) {
  return (
    <nav aria-label="Task workspace sections" className="h-full">
      <ul className="space-y-1" role="list">
        {sections.map((sectionId) => {
          const current = sectionId === active;
          return (
            <li key={sectionId}>
              <button
                type="button"
                aria-current={current ? 'page' : undefined}
                onClick={() => onSelect(sectionId)}
                className={[
                  'w-full rounded-[var(--radius-md)] px-3 py-2 text-left text-sm transition-colors',
                  current
                    ? 'bg-[var(--color-primary-light)] font-medium text-[var(--color-primary)]'
                    : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)] hover:text-[var(--color-text-primary)]',
                ].join(' ')}
              >
                {TASK_WORKSPACE_SECTION_LABELS[sectionId]}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-6 border-t border-[var(--color-border)] pt-4">
        <Link
          href={`/app/projects/${encodeURIComponent(projectId)}`}
          className="block px-3 text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] hover:underline"
        >
          ← {projectName ? `Back to ${projectName}` : 'Back to project'}
        </Link>
      </div>
    </nav>
  );
}
