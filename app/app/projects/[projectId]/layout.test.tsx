import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProjectLayout from './layout';

const mocks = vi.hoisted(() => ({
  activeWorkspace: null as null | { id: string; name: string; type: string; role: string; organizationRole: null },
  permissionState: null as unknown,
  pathname: '/app/projects/project-1/tasks',
  getProject: vi.fn(),
}));

function setPermissions(permissions: string[]) {
  mocks.permissionState = {
    isLoading: false,
    accessStatus: null,
    can: (p: string) => permissions.includes(p),
    canAny: (list: string[]) => list.some((p) => permissions.includes(p)),
    canAll: (list: string[]) => list.every((p) => permissions.includes(p)),
  };
}

vi.mock('next/navigation', () => ({
  usePathname: () => mocks.pathname,
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) =>
    <a href={href} {...props}>{children}</a>,
}));
vi.mock('@/providers/WorkspaceProvider', () => ({
  useWorkspaceContext: () => ({ activeWorkspace: mocks.activeWorkspace, loading: false }),
}));
vi.mock('@/providers/ProjectPermissionsProvider', () => ({
  ProjectPermissionsProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  usePermissions: () => mocks.permissionState,
}));
vi.mock('@/services/projects', () => ({
  getProject: mocks.getProject,
}));

function primaryNav() {
  return screen.getByRole('navigation', { name: 'Project sections' });
}

function sectionNav() {
  return screen.queryByRole('navigation', { name: 'Section pages' });
}

function primaryLabels() {
  return within(primaryNav()).getAllByRole('link').map((link) => link.textContent);
}

function sectionLabels() {
  const nav = sectionNav();
  return nav ? within(nav).getAllByRole('link').map((link) => link.textContent) : [];
}

describe('ProjectLayout — grouped navigation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.pathname = '/app/projects/project-1/tasks';
    setPermissions(['project.view', 'task.view', 'project.report.view', 'project.settings.manage']);
    mocks.activeWorkspace = { id: 'ws-1', name: 'Alpha', type: 'COMPANY', role: 'OWNER', organizationRole: null };
    mocks.getProject.mockResolvedValue({ id: 'project-1', type: 'GENERAL', workflowMode: 'SPRINTS' });
  });

  it('renders primary groups in fixed order and links to first visible child', async () => {
    render(<ProjectLayout><div>Page content</div></ProjectLayout>);
    await screen.findByRole('link', { name: 'Work' });

    expect(primaryLabels()).toEqual(['Overview', 'Work', 'Members', 'Development', 'Insights', 'Settings']);
    expect(within(primaryNav()).getByRole('link', { name: 'Overview' })).toHaveAttribute('href', '/app/projects/project-1');
    expect(within(primaryNav()).getByRole('link', { name: 'Work' })).toHaveAttribute('href', '/app/projects/project-1/tasks');
    expect(within(primaryNav()).getByRole('link', { name: 'Members' })).toHaveAttribute('href', '/app/projects/project-1/members');
    expect(within(primaryNav()).getByRole('link', { name: 'Development' })).toHaveAttribute('href', '/app/projects/project-1/code');
    expect(within(primaryNav()).getByRole('link', { name: 'Insights' })).toHaveAttribute('href', '/app/projects/project-1/activity');
    expect(within(primaryNav()).getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/app/projects/project-1/settings');
  });

  it('highlights the active primary tab and sub-tab from the pathname', async () => {
    render(<ProjectLayout><div>Page content</div></ProjectLayout>);
    await screen.findByRole('link', { name: 'Work' });

    expect(within(primaryNav()).getByRole('link', { name: 'Work' })).toHaveAttribute('aria-current', 'page');
    expect(within(primaryNav()).getByRole('link', { name: 'Overview' })).not.toHaveAttribute('aria-current');
    expect(within(sectionNav()!).getByRole('link', { name: 'Tasks' })).toHaveAttribute('aria-current', 'page');
    expect(within(sectionNav()!).getByRole('link', { name: 'Sprints' })).not.toHaveAttribute('aria-current');
  });

  it.each([
    ['Overview', '/app/projects/project-1', 'Overview', null],
    ['Tasks', '/app/projects/project-1/tasks', 'Work', 'Tasks'],
    ['Members', '/app/projects/project-1/members', 'Members', null],
    ['Code', '/app/projects/project-1/code', 'Development', 'Code'],
    ['Activity', '/app/projects/project-1/activity', 'Insights', 'Activity'],
    ['Settings', '/app/projects/project-1/settings', 'Settings', null],
  ] as const)('highlights %s route', async (_name, pathname, primary, secondary) => {
    mocks.pathname = pathname;
    render(<ProjectLayout><div>Page content</div></ProjectLayout>);
    await screen.findByRole('navigation', { name: 'Project sections' });

    expect(within(primaryNav()).getByRole('link', { name: primary })).toHaveAttribute('aria-current', 'page');
    if (secondary) {
      expect(within(sectionNav()!).getByRole('link', { name: secondary })).toHaveAttribute('aria-current', 'page');
    } else {
      expect(sectionNav()).not.toBeInTheDocument();
    }
  });

  it('shows no sub-row for Overview, Members and Settings', async () => {
    for (const pathname of ['/app/projects/project-1', '/app/projects/project-1/members', '/app/projects/project-1/settings']) {
      mocks.pathname = pathname;
      const view = render(<ProjectLayout><div>Page content</div></ProjectLayout>);
      await screen.findByRole('navigation', { name: 'Project sections' });
      expect(sectionNav()).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it('shows Sprints under Work only for SPRINTS projects', async () => {
    mocks.getProject.mockResolvedValue({ id: 'project-1', type: 'GENERAL', workflowMode: 'SPRINTS' });
    render(<ProjectLayout><div>Page content</div></ProjectLayout>);
    await screen.findByRole('link', { name: 'Work' });
    expect(sectionLabels()).toContain('Sprints');
  });

  it('hides Sprints for BACKLOG_ONLY projects', async () => {
    mocks.getProject.mockResolvedValue({ id: 'project-1', type: 'GENERAL', workflowMode: 'BACKLOG_ONLY' });
    render(<ProjectLayout><div>Page content</div></ProjectLayout>);
    await screen.findByRole('link', { name: 'Work' });
    expect(sectionLabels()).not.toContain('Sprints');
  });

  it('hides tabs by permissions and workflow mode', async () => {
    setPermissions(['project.view']);
    mocks.getProject.mockResolvedValue({ id: 'project-1', type: 'GENERAL', workflowMode: 'BACKLOG_ONLY' });
    mocks.pathname = '/app/projects/project-1/milestones';
    render(<ProjectLayout><div>Page content</div></ProjectLayout>);
    await screen.findByRole('navigation', { name: 'Project sections' });

    expect(primaryLabels()).toEqual(['Overview', 'Work', 'Members', 'Development', 'Insights']);
    expect(within(primaryNav()).queryByRole('link', { name: 'Settings' })).not.toBeInTheDocument();
    expect(sectionLabels()).toEqual(['Checklists', 'Reviews', 'Milestones']);
  });

  it('hides Insights when neither Activity nor Reports is visible', async () => {
    setPermissions(['task.view']);
    mocks.getProject.mockResolvedValue({ id: 'project-1', type: 'GENERAL', workflowMode: 'SPRINTS' });
    render(<ProjectLayout><div>Page content</div></ProjectLayout>);
    await screen.findByRole('navigation', { name: 'Project sections' });
    expect(primaryLabels()).not.toContain('Insights');
  });

  it('hides a group with no visible children', async () => {
    setPermissions([]);
    render(<ProjectLayout><div>Page content</div></ProjectLayout>);
    await screen.findByRole('navigation', { name: 'Project sections' });
    expect(primaryLabels()).toEqual(['Overview']);
  });

  it('shows Developer activity once in Development and not the old Dev activity label', async () => {
    mocks.pathname = '/app/projects/project-1/dev-activity';
    render(<ProjectLayout><div>Page content</div></ProjectLayout>);
    await screen.findByRole('navigation', { name: 'Project sections' });

    expect(within(primaryNav()).getByRole('link', { name: 'Development' })).toHaveAttribute('aria-current', 'page');
    const devLinks = screen.getAllByRole('link', { name: 'Developer activity' });
    expect(devLinks).toHaveLength(1);
    expect(devLinks[0]).toHaveAttribute('href', '/app/projects/project-1/dev-activity');
    expect(screen.queryByRole('link', { name: 'Dev activity' })).not.toBeInTheDocument();
  });

  it('follows project type child order inside groups', async () => {
    mocks.pathname = '/app/projects/project-1/tasks';
    mocks.getProject.mockResolvedValue({ id: 'project-1', type: 'DESIGN', workflowMode: 'SPRINTS' });
    render(<ProjectLayout><div>Page content</div></ProjectLayout>);
    await screen.findByRole('link', { name: 'Work' });

    // DESIGN order: tasks, reviews, checklists, sprints, milestones (visible ones in Work group)
    expect(sectionLabels()).toEqual(['Tasks', 'Reviews', 'Checklists', 'Sprints', 'Milestones']);
  });

  it('keeps section nav accessible with distinct labels and aria-current', async () => {
    render(<ProjectLayout><div>Page content</div></ProjectLayout>);
    await screen.findByRole('navigation', { name: 'Project sections' });
    const sub = screen.getByRole('navigation', { name: 'Section pages' });
    expect(within(sub).getByRole('link', { name: 'Tasks' })).toHaveAttribute('aria-current', 'page');
  });
});
