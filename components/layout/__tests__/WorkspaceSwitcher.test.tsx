import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { WorkspaceSwitcher } from '../WorkspaceSwitcher';
import type { WorkspaceSummary } from '@/types/navigation';

const push = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));

const workspaces: WorkspaceSummary[] = [
  { id: 'ws-1', name: 'Acme Corp', kind: 'company' },
  { id: 'ws-2', name: 'Personal', kind: 'individual' },
];

function makeWorkspaces(count: number): WorkspaceSummary[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `ws-${index + 1}`,
    name: `Workspace ${index + 1}`,
    kind: index % 2 === 0 ? 'company' : 'individual',
  }));
}

describe('WorkspaceSwitcher', () => {
  beforeEach(() => {
    push.mockReset();
  });

  it('shows the active workspace trigger with name and type when expanded', () => {
    render(
      <WorkspaceSwitcher
        workspaces={workspaces}
        activeWorkspaceId="ws-1"
        onWorkspaceChange={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /Switch workspace: Acme Corp, Company/ })).toBeInTheDocument();
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    expect(screen.getByText('Company')).toBeInTheDocument();
  });

  it('renders the workspace list and marks the current workspace with a check', async () => {
    const user = userEvent.setup();
    render(
      <WorkspaceSwitcher
        workspaces={workspaces}
        activeWorkspaceId="ws-1"
        onWorkspaceChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Switch workspace: Acme Corp, Company/ }));

    const dialog = screen.getByRole('dialog', { name: 'Workspaces' });
    expect(within(dialog).getByText('Workspaces')).toBeInTheDocument();
    const current = within(dialog).getByRole('option', { name: /Acme Corp/ });
    expect(current).toHaveAttribute('aria-current', 'true');
    expect(current.querySelector('svg')).toBeTruthy();
    expect(within(dialog).getByRole('option', { name: /Personal/ })).toBeInTheDocument();
  });

  it('shows Create new workspace row even with one workspace and navigates to the create route', async () => {
    const user = userEvent.setup();
    render(
      <WorkspaceSwitcher
        workspaces={[workspaces[0]]}
        activeWorkspaceId="ws-1"
        onWorkspaceChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Switch workspace: Acme Corp, Company/ }));
    const createRow = screen.getByRole('option', { name: /Create new workspace/ });
    expect(createRow).toBeInTheDocument();
    await user.click(createRow);

    expect(push).toHaveBeenCalledWith('/app/workspaces');
  });

  it('selecting a workspace switches and closes the panel', async () => {
    const user = userEvent.setup();
    const onWorkspaceChange = vi.fn();
    render(
      <WorkspaceSwitcher
        workspaces={workspaces}
        activeWorkspaceId="ws-1"
        onWorkspaceChange={onWorkspaceChange}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Switch workspace: Acme Corp, Company/ }));
    await user.click(screen.getByRole('option', { name: /Personal/ }));

    expect(onWorkspaceChange).toHaveBeenCalledWith('ws-2');
    expect(screen.queryByRole('dialog', { name: 'Workspaces' })).not.toBeInTheDocument();
  });

  it('closes on Escape and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    render(
      <WorkspaceSwitcher
        workspaces={workspaces}
        activeWorkspaceId="ws-1"
        onWorkspaceChange={vi.fn()}
      />,
    );

    const trigger = screen.getByRole('button', { name: /Switch workspace: Acme Corp, Company/ });
    await user.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Workspaces' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Workspaces' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('shows search when there are more than 6 workspaces and filters results', async () => {
    const user = userEvent.setup();
    render(
      <WorkspaceSwitcher
        workspaces={makeWorkspaces(7)}
        activeWorkspaceId="ws-1"
        onWorkspaceChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Switch workspace: Workspace 1, Company/ }));
    const search = screen.getByRole('searchbox', { name: 'Search workspaces' });
    expect(search).toBeInTheDocument();

    await user.type(search, 'Workspace 7');
    expect(screen.getByRole('option', { name: /Workspace 7/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Workspace 2/ })).not.toBeInTheDocument();
  });

  it('keeps the workspace name accessible when collapsed', () => {
    render(
      <WorkspaceSwitcher
        workspaces={workspaces}
        activeWorkspaceId="ws-1"
        onWorkspaceChange={vi.fn()}
        collapsed
      />,
    );

    expect(screen.getByRole('button', { name: /Switch workspace: Acme Corp, Company/ })).toBeInTheDocument();
    expect(screen.queryByText('Company')).not.toBeInTheDocument();
  });
});
