'use client';

import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Select } from '@/components/ui/Select';
import { TASK_WORKSPACE_SECTION_LABELS } from '@/lib/project-type';
import type { TaskActivityItem, TaskAssignee, TaskPersonRef } from '@/services/tasks';
import { TaskWorkspaceSidebar, type WorkspaceSection } from './TaskWorkspaceSidebar';

function formatMinutes(total: number): string {
  if (total <= 0) return '0m';
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

export function TaskWorkspaceLayout({
  activeSection,
  onSectionChange,
  projectId,
  projectName,
  sections,
  header,
  children,
  assignees,
  assignedBy,
  reviewer,
  startDate,
  dueDate,
  overdue,
  recentActivity,
  onContactOwner,
  onReportBlocker,
  canReportBlocker,
  timeTrackingEnabled,
  totalTimeMinutes,
  onLogTime,
}: {
  activeSection: WorkspaceSection;
  onSectionChange: (s: WorkspaceSection) => void;
  projectId: string;
  projectName?: string;
  sections: readonly WorkspaceSection[];
  header: ReactNode;
  children: ReactNode;
  assignees: TaskAssignee[];
  assignedBy: string | null;
  reviewer: TaskPersonRef | null;
  startDate: string | null;
  dueDate: string | null;
  overdue: boolean;
  recentActivity: TaskActivityItem[];
  onContactOwner: () => void;
  onReportBlocker: () => void;
  canReportBlocker: boolean;
  timeTrackingEnabled?: boolean;
  totalTimeMinutes?: number;
  onLogTime?: () => void;
}) {
  return (
    <div className="space-y-4">
      {header}

      <div className="lg:hidden">
        <Select
          id="task-workspace-section"
          label="Section"
          value={activeSection}
          onChange={(e) => onSectionChange(e.target.value as WorkspaceSection)}
          options={sections.map((section) => ({
            value: section,
            label: TASK_WORKSPACE_SECTION_LABELS[section],
          }))}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[220px_minmax(0,1fr)_280px]">
        <aside className="hidden lg:block">
          <Card className="sticky top-4 p-3">
            <TaskWorkspaceSidebar
              active={activeSection}
              onSelect={onSectionChange}
              projectId={projectId}
              projectName={projectName}
              sections={sections}
            />
          </Card>
        </aside>

        <main id="task-workspace-main" className="min-w-0">
          {children}
        </main>

        <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
          <Card className="p-4">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-[var(--color-text-secondary)]">Assigned to</p>
            {assignees.length === 0 ? (
              <p className="text-sm text-[var(--color-text-secondary)]">Unassigned</p>
            ) : (
              <ul className="space-y-1">
                {assignees.map((a) => (
                  <li key={a.userId} className="text-sm text-[var(--color-text-primary)]">{a.user.name}</li>
                ))}
              </ul>
            )}
            {assignedBy ? <p className="mt-2 text-xs text-[var(--color-text-secondary)]">Assigned by {assignedBy}</p> : null}
            {reviewer ? <p className="mt-1 text-xs text-[var(--color-text-secondary)]">Reviewer: {reviewer.name}</p> : null}
          </Card>

          <Card className="p-4">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-[var(--color-text-secondary)]">Dates</p>
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--color-text-secondary)]">Start</dt>
                <dd>{startDate ? new Date(startDate).toLocaleDateString() : '—'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--color-text-secondary)]">Due</dt>
                <dd className={overdue ? 'font-medium text-[var(--color-error)]' : ''}>
                  {dueDate ? new Date(dueDate).toLocaleDateString() : '—'}
                  {overdue ? ' (overdue)' : ''}
                </dd>
              </div>
            </dl>
          </Card>

          <Card className="p-4">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-[var(--color-text-secondary)]">Recent activity</p>
            {recentActivity.length === 0 ? (
              <p className="text-sm text-[var(--color-text-secondary)]">No recent activity.</p>
            ) : (
              <ul className="space-y-2" role="list">
                {recentActivity.slice(0, 5).map((item) => (
                  <li key={item.id} className="text-sm">
                    <p className="font-medium">{item.action.replace(/[._]/g, ' ')}</p>
                    <p className="text-xs text-[var(--color-text-secondary)]">{new Date(item.createdAt).toLocaleString()}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <div className="flex flex-col gap-2">
            <Card className="p-4">
              <h2 className="mb-2 text-sm font-semibold">Quick actions</h2>
              <div className="flex flex-col gap-2">
                <Button size="sm" variant="secondary" onClick={onContactOwner}>Contact task owner</Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={onLogTime}
                  disabled={!timeTrackingEnabled || !onLogTime}
                  title={!timeTrackingEnabled ? 'Time tracking is disabled for this workspace' : 'Log time'}
                >
                  {timeTrackingEnabled ? `Log time · ${formatMinutes(totalTimeMinutes ?? 0)}` : 'Log time'}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={onReportBlocker}
                  disabled={!canReportBlocker || !onReportBlocker}
                  title={!canReportBlocker ? 'Only assigned members can report blockers' : 'Report a blocker'}
                >
                  Report a blocker
                </Button>
              </div>
            </Card>
          </div>
        </aside>
      </div>
    </div>
  );
}
