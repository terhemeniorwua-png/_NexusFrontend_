/**
 * app/app/integrations/page.test.tsx
 */

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import IntegrationsPage from './page';

const WS_ID = 'ws-int-test';
const USER_ID = 'user-1';

const router = { push: vi.fn(), replace: vi.fn() };
let searchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/app/integrations',
  useSearchParams: () => searchParams,
}));

const mockCtx = {
  activeWorkspace: { id: WS_ID, name: 'Test WS', type: 'COMPANY' as const, role: 'OWNER' as 'OWNER' | 'ADMIN' | 'MEMBER' | 'GUEST' },
  workspaces: [],
  user: { id: USER_ID, name: 'Ada', email: 'ada@test.com' },
  loading: false,
  switchToWorkspace: vi.fn(),
};
vi.mock('@/providers/WorkspaceProvider', () => ({ useWorkspaceContext: () => mockCtx }));

function ok(data: unknown, status = 200) {
  return new Response(JSON.stringify({ success: true, data }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
function fail(code: string, message: string, status = 400) {
  return new Response(JSON.stringify({ success: false, error: { code, message } }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function fakeIntegration(overrides: Record<string, unknown> = {}) {
  return {
    id: 'int-1',
    provider: 'SLACK',
    status: 'ACTIVE',
    enabled: true,
    workspaceId: WS_ID,
    externalEmail: 'team@example.com',
    scopes: ['chat:write', 'channels:read'],
    lastSyncedAt: '2026-11-16T10:00:00.000Z',
    lastError: null,
    config: { slackChannelId: 'C123' },
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function fakeSlackMe(overrides: Record<string, unknown> = {}) {
  return {
    status: 'NOT_LINKED',
    linked: false,
    workspaceConnected: true,
    slackUserId: null,
    slackTeamId: null,
    slackTeamName: null,
    slackEmail: null,
    ...overrides,
  };
}

function mockFetch(overrides?: (url: string, init?: RequestInit) => Response | Promise<Response> | null) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const u = String(url);
    const override = overrides?.(u, init as RequestInit | undefined);
    if (override) return await override;
    if (u.includes('/dev-integrations/connections')) return ok([]);
    if (u.includes('/integrations/slack/me')) return ok(fakeSlackMe());
    if (u.includes('/imports?')) return ok([]);
    if (u.includes('/projects?')) return ok({ items: [], nextCursor: null });
    if (u.includes('/api/backend/integrations?workspaceId=')) return ok([fakeIntegration()]);
    return ok([]);
  });
}

describe('IntegrationsPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    searchParams = new URLSearchParams();
    mockCtx.activeWorkspace = { id: WS_ID, name: 'Test WS', type: 'COMPANY' as const, role: 'OWNER' };
    mockCtx.user = { id: USER_ID, name: 'Ada', email: 'ada@test.com' };
  });

  it('loads integrations for the active workspace', async () => {
    const fetchMock = mockFetch();
    render(<IntegrationsPage />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining(`/api/backend/integrations?workspaceId=${WS_ID}`),
      expect.any(Object),
    ));
    expect(await screen.findByText('Slack')).toBeInTheDocument();
    expect(screen.getByText('team@example.com')).toBeInTheDocument();
    expect(screen.getAllByText(/Last sync:/i).length).toBeGreaterThan(0);
  });

  it('shows OAuth callback result and allows dismissing it', async () => {
    searchParams = new URLSearchParams('integration=SLACK&status=connected');
    mockFetch();
    const user = userEvent.setup();
    render(<IntegrationsPage />);
    expect(await screen.findByText(/Slack connected successfully/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(router.replace).toHaveBeenCalled();
  });

  it('hides connect/disconnect actions for read-only members', async () => {
    mockCtx.activeWorkspace = { id: WS_ID, name: 'Test WS', type: 'COMPANY' as const, role: 'MEMBER' };
    mockFetch();
    render(<IntegrationsPage />);
    expect(await screen.findByText('Slack')).toBeInTheDocument();
    expect(screen.getByText(/read-only access to integrations/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Disconnect' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Connect' })).not.toBeInTheDocument();
    expect(screen.getAllByText(/Read-only|Admin only/).length).toBeGreaterThan(0);
  });

  it('shows Reconnect and Sync now for integrations with invalid token/error', async () => {
    mockFetch((u, init) => {
      const method = init?.method ?? 'GET';
      if (u.includes('/dev-integrations/connections')) return ok([]);
      if (u.includes('/integrations/slack/me')) return ok(fakeSlackMe());
      if (u.includes('/imports?')) return ok([]);
      if (u.includes('/projects?')) return ok({ items: [], nextCursor: null });
      if (u.endsWith('/sync') && method === 'POST') return ok({ id: 'job-1', integrationId: 'int-1', status: 'PENDING', createdAt: new Date().toISOString() });
      if (u.endsWith('/status')) return ok({ lastSyncedAt: '2026-11-16T12:00:00.000Z', lastError: null });
      if (u.includes('/api/backend/integrations?workspaceId=')) return ok([fakeIntegration({ status: 'ERROR', lastError: 'token expired' })]);
      return null;
    });
    const user = userEvent.setup();
    render(<IntegrationsPage />);
    expect(await screen.findByText(/Reconnect required/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reconnect' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sync now' }));
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/integrations/int-1/sync'),
      expect.objectContaining({ method: 'POST' }),
    ));
  });

  it('shows permission denied state on 403', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes('/integrations/slack/me')) return ok(fakeSlackMe());
      if (u.includes('/dev-integrations/connections')) return fail('FORBIDDEN', 'Forbidden', 403);
      return fail('FORBIDDEN', 'Forbidden', 403);
    });
    render(<IntegrationsPage />);
    await waitFor(() => expect(screen.queryByLabelText('Loading integrations')).not.toBeInTheDocument());
    expect(screen.getByText(/do not have access/i)).toBeInTheDocument();
  });

  it('renders Your Slack when workspace is not connected', async () => {
    mockFetch((u) => {
      if (u.includes('/integrations/slack/me')) return ok(fakeSlackMe({ status: 'WORKSPACE_NOT_CONNECTED', workspaceConnected: false }));
      return null;
    });
    render(<IntegrationsPage />);
    expect(await screen.findByRole('heading', { name: 'Your Slack' })).toBeInTheDocument();
    expect(await screen.findByText(/Ask your workspace owner to connect Slack first/i)).toBeInTheDocument();
  });

  it('renders Your Slack when not linked', async () => {
    mockFetch((u) => {
      if (u.includes('/integrations/slack/me')) return ok(fakeSlackMe({ status: 'NOT_LINKED', linked: false, workspaceConnected: true }));
      return null;
    });
    render(<IntegrationsPage />);
    expect(await screen.findByText(/Connect your Slack account to receive PITERON notifications in Slack/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Connect my Slack' })).toBeInTheDocument();
  });

  it('renders Your Slack when linked', async () => {
    mockFetch((u) => {
      if (u.includes('/integrations/slack/me')) return ok(fakeSlackMe({ status: 'LINKED', linked: true, workspaceConnected: true, slackEmail: 'ada@slack.test', slackTeamName: 'Acme Slack' }));
      return null;
    });
    render(<IntegrationsPage />);
    expect(await screen.findByText(/Your Slack account is linked/i)).toBeInTheDocument();
    expect(screen.getByText(/ada@slack.test/)).toBeInTheDocument();
    const yourSlack = screen.getByRole('heading', { name: 'Your Slack' }).closest('section');
    expect(yourSlack).not.toBeNull();
    expect(within(yourSlack as HTMLElement).getByRole('button', { name: 'Disconnect' })).toBeInTheDocument();
  });

  it('shows Your Slack for members without admin rights', async () => {
    mockCtx.activeWorkspace = { id: WS_ID, name: 'Test WS', type: 'COMPANY' as const, role: 'MEMBER' };
    mockFetch((u) => {
      if (u.includes('/integrations/slack/me')) return ok(fakeSlackMe({ status: 'NOT_LINKED', linked: false, workspaceConnected: true }));
      return null;
    });
    render(<IntegrationsPage />);
    expect(await screen.findByRole('heading', { name: 'Your Slack' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Connect my Slack' })).toBeInTheDocument();
  });

  it('connects my Slack by navigating to returned URL once and disables while pending', async () => {
    const user = userEvent.setup();
    let resolveUrl: ((v: Response) => void) | null = null;
    const assign = vi.fn();
    const originalLocation = window.location;
    Object.defineProperty(window, 'location', { configurable: true, value: { ...originalLocation, assign } });

    mockFetch((u, init) => {
      const method = init?.method ?? 'GET';
      if (u.includes('/integrations/slack/me/connect') && method === 'GET') {
        return new Promise<Response>((resolve) => { resolveUrl = resolve; });
      }
      if (u.includes('/integrations/slack/me')) return ok(fakeSlackMe({ status: 'NOT_LINKED', linked: false, workspaceConnected: true }));
      return null;
    });

    render(<IntegrationsPage />);
    const connectBtn = await screen.findByRole('button', { name: 'Connect my Slack' });
    await user.click(connectBtn);
    expect(connectBtn).toBeDisabled();
    expect(resolveUrl).not.toBeNull();
    resolveUrl!(ok({ url: 'https://slack.example/oauth' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://slack.example/oauth'));
    expect(assign).toHaveBeenCalledTimes(1);

    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
  });

  it('disconnects my Slack after confirmation', async () => {
    const user = userEvent.setup();
    const calls: Array<{ url: string; method: string }> = [];
    mockFetch((u, init) => {
      const method = init?.method ?? 'GET';
      calls.push({ url: u, method });
      if (u.includes('/integrations/slack/me') && method === 'DELETE') return ok({ disconnected: true });
      if (u.includes('/integrations/slack/me')) return ok(fakeSlackMe({ status: 'LINKED', linked: true, workspaceConnected: true, slackEmail: 'ada@slack.test' }));
      return null;
    });

    render(<IntegrationsPage />);
    const yourSlack = (await screen.findByRole('heading', { name: 'Your Slack' })).closest('section');
    expect(yourSlack).not.toBeNull();
    await user.click(await within(yourSlack as HTMLElement).findByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByText(/Disconnect your personal Slack account/i)).toBeInTheDocument();
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Disconnect' }));

    await waitFor(() => expect(calls.some((c) => c.url.includes('/integrations/slack/me') && c.method === 'DELETE')).toBe(true));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Connect my Slack' })).toBeInTheDocument());
  });

  it('maps Slack member callback codes to calm messages', async () => {
    searchParams = new URLSearchParams('integration=slack-member&status=wrong_team');
    mockFetch();
    render(<IntegrationsPage />);
    expect(await screen.findByText(/different Slack workspace/i)).toBeInTheDocument();
  });

  it('maps Slack member denied callback to calm info message', async () => {
    searchParams = new URLSearchParams('integration=slack_member&status=denied');
    mockFetch();
    render(<IntegrationsPage />);
    expect(await screen.findByText(/Slack connection was cancelled/i)).toBeInTheDocument();
  });
});
