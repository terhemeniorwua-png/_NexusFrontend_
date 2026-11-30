'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ProjectUnavailableState } from '@/components/shared/PageAccessState';
import { Skeleton } from '@/components/ui/Skeleton';
import { orderTabsForType, type ProjectTabKey } from '@/lib/project-type';
import { useWorkspaceContext } from '@/providers/WorkspaceProvider';
import {
  ProjectPermissionsProvider,
  usePermissions,
} from '@/providers/ProjectPermissionsProvider';
import { getProject } from '@/services/projects';

interface ProjectTab {
  key: ProjectTabKey;
  href: string;
  label: string;
  exact?: boolean;
  visible: boolean;
}

type PrimaryGroupKey = 'overview' | 'work' | 'members' | 'development' | 'insights' | 'settings';

interface PrimaryGroup {
  key: PrimaryGroupKey;
  label: string;
  children: ProjectTab[];
}

function isTabActive(tab: ProjectTab, pathname: string): boolean {
  return tab.exact ? pathname === tab.href : pathname.startsWith(tab.href);
}

function ProjectLayoutContent({
  projectId,
  pathname,
  children,
}: {
  projectId: string;
  pathname: string;
  children: React.ReactNode;
}) {
  const { can, isLoading, accessStatus } = usePermissions();
  const { activeWorkspace } = useWorkspaceContext();
  const [workflowMode, setWorkflowMode] = useState<'SPRINTS' | 'BACKLOG_ONLY' | null>(null);
  const [projectType, setProjectType] = useState<unknown>(null);

  const loadProject = useCallback(async () => {
    if (!activeWorkspace) return;
    try {
      const data = await getProject(activeWorkspace.id, projectId);
      setWorkflowMode(data.workflowMode);
      setProjectType(data.type);
    } catch {
      // Workflow mode is only used to hide the Sprints tab; fail silently.
      // A failed lookup also drops the type so today's order is used.
      setProjectType(null);
    }
  }, [activeWorkspace, projectId]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => active ? loadProject() : undefined);
    return () => { active = false; };
  }, [loadProject]);

  const sprintsEnabled = workflowMode === 'SPRINTS';
  const base = `/app/projects/${encodeURIComponent(projectId)}`;

  const allTabs: ProjectTab[] = useMemo(() => [
    { key: 'overview', href: base, label: 'Overview', exact: true, visible: true },
    { key: 'tasks', href: `${base}/tasks`, label: 'Tasks', visible: can('task.view') },
    { key: 'sprints', href: `${base}/sprints`, label: 'Sprints', visible: can('project.view') && sprintsEnabled },
    { key: 'members', href: `${base}/members`, label: 'Members', visible: can('project.view') },
    { key: 'checklists', href: `${base}/checklists`, label: 'Checklists', visible: can('project.view') },
    { key: 'reviews', href: `${base}/reviews`, label: 'Reviews', visible: can('project.view') },
    { key: 'milestones', href: `${base}/milestones`, label: 'Milestones', visible: can('project.view') },
    { key: 'code', href: `${base}/code`, label: 'Code', visible: can('project.view') },
    { key: 'dev-activity', href: `${base}/dev-activity`, label: 'Developer activity', exact: true, visible: can('project.view') },
    { key: 'activity', href: `${base}/activity`, label: 'Activity', visible: can('project.view') },
    { key: 'reports', href: `${base}/reports`, label: 'Reports', visible: can('project.report.view') },
    { key: 'settings', href: `${base}/settings`, label: 'Settings', visible: can('project.settings.manage') },
  ], [base, can, sprintsEnabled]);

  const groups: PrimaryGroup[] = useMemo(() => {
    const byKey = new Map(allTabs.map((tab) => [tab.key, tab]));
    const pick = (keys: ProjectTabKey[]): ProjectTab[] => {
      const selected = keys.map((key) => byKey.get(key)).filter((tab): tab is ProjectTab => Boolean(tab));
      return orderTabsForType(selected, projectType).filter((tab) => tab.visible);
    };

    const defs: Array<{ key: PrimaryGroupKey; label: string; keys: ProjectTabKey[] }> = [
      { key: 'overview', label: 'Overview', keys: ['overview'] },
      { key: 'work', label: 'Work', keys: ['tasks', 'sprints', 'milestones', 'checklists', 'reviews'] },
      { key: 'members', label: 'Members', keys: ['members'] },
      { key: 'development', label: 'Development', keys: ['code', 'dev-activity'] },
      { key: 'insights', label: 'Insights', keys: ['activity', 'reports'] },
      { key: 'settings', label: 'Settings', keys: ['settings'] },
    ];

    return defs
      .map((def) => ({ key: def.key, label: def.label, children: pick(def.keys) }))
      .filter((group) => group.children.length > 0);
  }, [allTabs, projectType]);

  const activeGroup = groups.find((group) => group.children.some((tab) => isTabActive(tab, pathname)));
  const activeSubTabs = activeGroup && activeGroup.children.length > 1 ? activeGroup.children : [];

  if (accessStatus) {
    return <ProjectUnavailableState status={accessStatus} />;
  }

  const primaryLinkClass = (isActive: boolean) => [
    'inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-[var(--radius-md)] px-3 text-sm font-medium transition-colors',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-surface)]',
    isActive
      ? 'bg-[var(--color-primary)] text-white'
      : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)]',
  ].join(' ');

  const secondaryLinkClass = (isActive: boolean) => [
    'inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-[var(--radius-md)] px-3 text-sm font-medium transition-colors',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-surface)]',
    isActive
      ? 'bg-[var(--color-surface-secondary)] text-[var(--color-text-primary)]'
      : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)] hover:text-[var(--color-text-primary)]',
  ].join(' ');

  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8">
      {isLoading ? (
        <nav aria-label="Project sections" className="mb-6 -mx-1" aria-busy="true">
          <div className="flex gap-1 overflow-x-auto px-1" aria-hidden="true">
            {Array.from({ length: 5 }).map((_, index) => (
              <Skeleton key={index} className="h-9 w-24 shrink-0 rounded-[var(--radius-md)]" />
            ))}
          </div>
          <span className="sr-only" role="status">Loading project sections…</span>
        </nav>
      ) : (
        <div className="mb-6 -mx-1 space-y-2">
          <nav aria-label="Project sections">
            <ol className="flex gap-1 overflow-x-auto px-1 pb-1" role="list">
              {groups.map((group) => {
                const isActive = activeGroup?.key === group.key;
                const href = group.children[0].href;
                return (
                  <li key={group.key}>
                    <Link
                      href={href}
                      aria-current={isActive ? 'page' : undefined}
                      className={primaryLinkClass(isActive)}
                    >
                      {group.label}
                    </Link>
                  </li>
                );
              })}
            </ol>
          </nav>
          {activeSubTabs.length > 0 && (
            <nav aria-label="Section pages">
              <ol className="flex gap-1 overflow-x-auto px-1 pb-1" role="list">
                {activeSubTabs.map((tab) => {
                  const isActive = isTabActive(tab, pathname);
                  return (
                    <li key={tab.href}>
                      <Link
                        href={tab.href}
                        aria-current={isActive ? 'page' : undefined}
                        className={secondaryLinkClass(isActive)}
                      >
                        {tab.label}
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </nav>
          )}
        </div>
      )}
      {children}
    </div>
  );
}

export default function ProjectLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { activeWorkspace } = useWorkspaceContext();

  // Extract projectId from pathname like /app/projects/[id]/...
  const match = pathname.match(/\/app\/projects\/([^/]+)/);
  const projectId = match?.[1];

  if (!projectId) return <>{children}</>;

  return (
    <ProjectPermissionsProvider
      workspaceId={activeWorkspace?.id ?? ''}
      projectId={projectId}
    >
      <ProjectLayoutContent projectId={projectId} pathname={pathname}>
        {children}
      </ProjectLayoutContent>
    </ProjectPermissionsProvider>
  );
}
