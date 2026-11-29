/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * app/app/ai/page.test.tsx
 */

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AIAssistantPage from './page';
import { AiMessage } from './ai-message';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/app/ai',
}));

const mockCtx = {
  activeWorkspace: { id: 'ws-1', name: 'Test WS', type: 'COMPANY' as const },
  workspaces: [],
  user: { id: 'user-1', name: 'Ada', email: 'ada@test.com' },
  loading: false,
  switchToWorkspace: vi.fn(),
};
vi.mock('@/providers/WorkspaceProvider', () => ({ useWorkspaceContext: () => mockCtx }));

vi.mock('@/services/ai', () => ({
  queryAI: vi.fn(),
  getAiHealth: vi.fn(),
  approveProposal: vi.fn(),
  rejectProposal: vi.fn(),
  getProposal: vi.fn(),
}));
import {
  queryAI,
  getAiHealth,
  approveProposal,
  rejectProposal,
  getProposal,
  type AiHealthStatus,
} from '@/services/ai';
import { ApiRequestError } from '@/lib/api';
const mockQuery = vi.mocked(queryAI);
const mockGetAiHealth = vi.mocked(getAiHealth);
const mockApproveProposal = vi.mocked(approveProposal);
const mockRejectProposal = vi.mocked(rejectProposal);
const mockGetProposal = vi.mocked(getProposal);

describe('AIAssistantPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mockQuery.mockResolvedValue({
      query: 'test',
      answer: null,
      references: [],
      message: 'AI service not yet configured.',
    });
    // Healthy provider by default: no banner is shown.
    mockGetAiHealth.mockResolvedValue({
      configured: true,
      status: 'up',
      latencyMs: 10,
    } as AiHealthStatus);
    mockApproveProposal.mockReset();
    mockRejectProposal.mockReset();
    mockGetProposal.mockReset();
  });

  it('renders the AI assistant heading', () => {
    render(<AIAssistantPage />);
    expect(screen.getByRole('heading', { name: 'AI Assistant', level: 1 })).toBeInTheDocument();
  });

  it('shows an empty conversation initially', () => {
    render(<AIAssistantPage />);
    expect(screen.getByText('Start a conversation')).toBeInTheDocument();
  });

  it('shows no banner when the AI provider is healthy', () => {
    mockGetAiHealth.mockResolvedValue({
      configured: true,
      status: 'up',
      latencyMs: 10,
    } as AiHealthStatus);
    render(<AIAssistantPage />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows "AI is not enabled on this server" when not configured', async () => {
    mockGetAiHealth.mockResolvedValue({
      configured: false,
      status: 'down',
      latencyMs: 0,
    } as AiHealthStatus);
    render(<AIAssistantPage />);
    expect(
      await screen.findByText('AI is not enabled on this server.'),
    ).toBeInTheDocument();
  });

  it('shows "temporarily unavailable" when the provider is down', async () => {
    mockGetAiHealth.mockResolvedValue({
      configured: true,
      status: 'down',
      latencyMs: 0,
    } as AiHealthStatus);
    render(<AIAssistantPage />);
    expect(
      await screen.findByText('The AI service is temporarily unavailable.'),
    ).toBeInTheDocument();
  });

  it('shows "temporarily unavailable" when the health request fails', async () => {
    mockGetAiHealth.mockRejectedValue(new Error('network down'));
    render(<AIAssistantPage />);
    expect(
      await screen.findByText('The AI service is temporarily unavailable.'),
    ).toBeInTheDocument();
  });

  it('shows nothing while the health check is loading', async () => {
    let resolveHealth: ((value: AiHealthStatus) => void) | undefined;
    mockGetAiHealth.mockReturnValue(
      new Promise((resolve) => {
        resolveHealth = resolve;
      }),
    );
    render(<AIAssistantPage />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    resolveHealth!({ configured: true, status: 'up', latencyMs: 5 });
    await waitFor(() =>
      expect(screen.queryByRole('alert')).not.toBeInTheDocument(),
    );
  });

  it.each([
    ['AI_NOT_CONFIGURED', 'AI is not set up on this server yet.'],
    [
      'AI_RATE_LIMITED',
      'The AI provider is busy. Please try again in a moment.',
    ],
    [
      'AI_TIMEOUT',
      'The AI took too long to respond. Please try again.',
    ],
    ['AI_UNAVAILABLE', 'The AI service is temporarily unavailable.'],
  ])('maps %s to a readable error message', async (code, expected) => {
    mockQuery.mockRejectedValue(new ApiRequestError('boom', 500, code));
    const user = userEvent.setup();
    render(<AIAssistantPage />);
    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'Hi');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    expect(
      (await screen.findAllByText(expected)).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it('keeps the generic message for an unknown error code', async () => {
    mockQuery.mockRejectedValue(
      new ApiRequestError('Something custom went wrong', 500, 'UNKNOWN_CODE'),
    );
    const user = userEvent.setup();
    render(<AIAssistantPage />);
    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'Hi');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    expect(
      (await screen.findAllByText('Something custom went wrong')).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it('sends a query when Send button is clicked', async () => {
    const user = userEvent.setup();
    render(<AIAssistantPage />);

    const textarea = screen.getByRole('textbox', { name: 'Your question' });
    await user.type(textarea, 'What tasks are assigned to me?');
    await user.click(screen.getByRole('button', { name: 'Send message' }));

    await waitFor(() => expect(mockQuery).toHaveBeenCalledWith(
      'What tasks are assigned to me?',
      'ws-1',
      undefined,
    ));
  });

  it('shows user message in the conversation', async () => {
    const user = userEvent.setup();
    render(<AIAssistantPage />);

    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'How many projects?');
    await user.click(screen.getByRole('button', { name: 'Send message' }));

    // The message appears in the conversation and as the conversation title.
    expect(screen.getAllByText('How many projects?')).toHaveLength(2);
  });

  it('shows AI response in the conversation', async () => {
    mockQuery.mockResolvedValue({
      query: 'test',
      answer: null,
      references: [],
      message: 'AI service not yet configured.',
    });
    const user = userEvent.setup();
    render(<AIAssistantPage />);

    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'Hello');
    await user.click(screen.getByRole('button', { name: 'Send message' }));

    expect(await screen.findByText('AI service not yet configured.')).toBeInTheDocument();
  });

  it('shows New conversation button after messages', async () => {
    const user = userEvent.setup();
    render(<AIAssistantPage />);

    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'Hi');
    await user.click(screen.getByRole('button', { name: 'Send message' }));

    expect(
      await screen.findByRole('button', { name: 'New conversation' })
    ).toBeInTheDocument();
  });

  it('clears the conversation when New conversation is clicked', async () => {
    const user = userEvent.setup();
    render(<AIAssistantPage />);

    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'Hi');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByRole('button', { name: 'New conversation' });

    await user.click(screen.getByRole('button', { name: 'New conversation' }));
    expect(screen.getByText('Start a conversation')).toBeInTheDocument();
  });
  it('renders a CREATE_PROJECT proposal card', async () => {
    mockQuery.mockResolvedValue({
      query: 'create',
      answer: 'I can propose that.',
      references: [],
      message: 'ok',
      proposals: [{
        id: 'p1',
        actionType: 'CREATE_PROJECT',
        summary: 'Create project',
        payload: { name: 'My Project', key: 'MYPROJ', description: 'A <b>desc</b>' },
        status: 'PROPOSED',
        expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
      }],
    } as any);
    const user = userEvent.setup();
    render(<AIAssistantPage />);
    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'Create a project for me');
    await user.click(screen.getByRole('button', { name: 'Send message' }));

    expect(await screen.findByText('Project proposal')).toBeInTheDocument();
    expect(screen.getByText('My Project')).toBeInTheDocument();
    expect(screen.getByText('MYPROJ')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument();
  });

  it('approve calls approveProposal and shows Project created with link', async () => {
    mockQuery.mockResolvedValue({
      query: 'create',
      answer: 'ok',
      references: [],
      message: 'ok',
      proposals: [{
        id: 'p1', actionType: 'CREATE_PROJECT', summary: 's',
        payload: { name: 'N', key: 'K', description: '' },
        status: 'PROPOSED', expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
      }],
    } as any);
    mockApproveProposal.mockResolvedValue({
      id: 'p1', workspaceId: 'ws-1', actionType: 'CREATE_PROJECT', status: 'EXECUTED',
      title: null, summary: null, payload: { name: 'N', key: 'K' }, sourceReferences: [],
      expiresAt: new Date().toISOString(), approvedAt: null, rejectedAt: null, executedAt: null,
      executionResult: { projectId: 'proj-99', key: 'K', name: 'N' }, failureReason: null,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    } as any);

    const user = userEvent.setup();
    render(<AIAssistantPage />);
    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'Create it');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByRole('button', { name: 'Approve' });
    await user.click(screen.getByRole('button', { name: 'Approve' }));

    await waitFor(() => expect(mockApproveProposal).toHaveBeenCalledWith('p1'));
    expect(await screen.findByText(/Project created/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View project' })).toHaveAttribute('href', '/app/projects/proj-99');
  });

  it('reject calls rejectProposal and shows Cancelled', async () => {
    mockQuery.mockResolvedValue({
      query: 'create', answer: 'ok', references: [], message: 'ok',
      proposals: [{ id: 'p1', actionType: 'CREATE_PROJECT', summary: 's', payload: { name: 'N', key: 'K' }, status: 'PROPOSED', expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() }],
    } as any);
    mockRejectProposal.mockResolvedValue({ id: 'p1', status: 'REJECTED' } as any);
    const user = userEvent.setup();
    render(<AIAssistantPage />);
    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'Create it');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByRole('button', { name: 'Reject' });
    await user.click(screen.getByRole('button', { name: 'Reject' }));
    await waitFor(() => expect(mockRejectProposal).toHaveBeenCalledWith('p1'));
    expect(await screen.findByText('Cancelled')).toBeInTheDocument();
  });

  it('shows inline error on approve failure and handles AI_ACTION_NOT_APPROVED refetch EXECUTED', async () => {
    mockQuery.mockResolvedValue({
      query: 'create', answer: 'ok', references: [], message: 'ok',
      proposals: [{ id: 'p1', actionType: 'CREATE_PROJECT', summary: 's', payload: { name: 'N', key: 'K' }, status: 'PROPOSED', expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() }],
    } as any);
    mockApproveProposal.mockRejectedValue(new ApiRequestError('not approved', 409, 'AI_ACTION_NOT_APPROVED'));
    mockGetProposal.mockResolvedValue({ id: 'p1', status: 'EXECUTED', executionResult: { projectId: 'proj-1' } } as any);
    const user = userEvent.setup();
    render(<AIAssistantPage />);
    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'Create it');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByRole('button', { name: 'Approve' });
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText(/Project created/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View project' })).toHaveAttribute('href', '/app/projects/proj-1');
  });

  it('handles AI_ACTION_NOT_APPROVED refetch REJECTED as Cancelled', async () => {
    mockQuery.mockResolvedValue({
      query: 'create', answer: 'ok', references: [], message: 'ok',
      proposals: [{ id: 'p1', actionType: 'CREATE_PROJECT', summary: 's', payload: { name: 'N', key: 'K' }, status: 'PROPOSED', expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() }],
    } as any);
    mockApproveProposal.mockRejectedValue(new ApiRequestError('not approved', 409, 'AI_ACTION_NOT_APPROVED'));
    mockGetProposal.mockResolvedValue({ id: 'p1', status: 'REJECTED', executionResult: null } as any);
    const user = userEvent.setup();
    render(<AIAssistantPage />);
    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'Create it');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByRole('button', { name: 'Approve' });
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('Cancelled')).toBeInTheDocument();
  });

  it('shows inline server error for expired/no permission', async () => {
    mockQuery.mockResolvedValue({
      query: 'create', answer: 'ok', references: [], message: 'ok',
      proposals: [{ id: 'p1', actionType: 'CREATE_PROJECT', summary: 's', payload: { name: 'N', key: 'K' }, status: 'PROPOSED', expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() }],
    } as any);
    mockApproveProposal.mockRejectedValue(new ApiRequestError('Expired', 410, 'AI_ACTION_EXPIRED'));
    const user = userEvent.setup();
    render(<AIAssistantPage />);
    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'Create it');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByRole('button', { name: 'Approve' });
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('This proposal has expired. Ask the assistant to propose it again.')).toBeInTheDocument();
  });

  it('disables proposal buttons while request is in flight', async () => {
    mockQuery.mockResolvedValue({
      query: 'create', answer: 'ok', references: [], message: 'ok',
      proposals: [{ id: 'p1', actionType: 'CREATE_PROJECT', summary: 's', payload: { name: 'N', key: 'K' }, status: 'PROPOSED', expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() }],
    } as any);
    let resolveApprove!: (v: any) => void;
    mockApproveProposal.mockReturnValue(new Promise((r) => { resolveApprove = r; }));
    const user = userEvent.setup();
    render(<AIAssistantPage />);
    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'Create it');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByRole('button', { name: 'Approve' });
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled());
    expect(screen.getByRole('button', { name: 'Reject' })).toBeDisabled();
    resolveApprove({ id: 'p1', status: 'EXECUTED', executionResult: { projectId: 'p' } });
    await screen.findByText(/Project created/);
  });

  it('escapes HTML in proposal payload', async () => {
    mockQuery.mockResolvedValue({
      query: 'create', answer: 'ok', references: [], message: 'ok',
      proposals: [{ id: 'p1', actionType: 'CREATE_PROJECT', summary: 's', payload: { name: '<img src=x onerror=alert(1)>', key: '<b>K</b>', description: '<script>alert(1)</script>' }, status: 'PROPOSED', expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() }],
    } as any);
    const user = userEvent.setup();
    const { container } = render(<AIAssistantPage />);
    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'Create it');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByText('<img src=x onerror=alert(1)>');
    expect(container.querySelector('img[src="x"]')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
  });

  it('renders guide citations as distinct chips and ignores unknown reference types', () => {
    const { container } = render(
      <AiMessage content={'See [guide:creating-a-project] and [widget:abc12345]'} references={[{ id: 'creating-a-project', type: 'guide', title: 'Creating a project' }]} />
    );
    expect(screen.getByText('Guide: Creating a project')).toBeInTheDocument();
    expect(screen.getByText('Widget · abc1')).toBeInTheDocument();
    expect(container.querySelector('a[href="#cite-guide-creating-a-project"]')).toBeNull();
  });

  it('sends conversationId from first response on second message', async () => {
    mockQuery
      .mockResolvedValueOnce({ query: 'first', answer: 'A1', references: [], message: 'ok', conversationId: 'server-conv-1' } as any)
      .mockResolvedValueOnce({ query: 'second', answer: 'A2', references: [], message: 'ok', conversationId: 'server-conv-1' } as any);
    const user = userEvent.setup();
    render(<AIAssistantPage />);

    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'first');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByText('A1');

    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'second');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByText('A2');

    expect(mockQuery).toHaveBeenNthCalledWith(1, 'first', 'ws-1', undefined);
    expect(mockQuery).toHaveBeenNthCalledWith(2, 'second', 'ws-1', 'server-conv-1');
  });

  it('keeps conversationId after reload from localStorage', async () => {
    mockQuery
      .mockResolvedValueOnce({ query: 'first', answer: 'A1', references: [], message: 'ok', conversationId: 'server-conv-1' } as any)
      .mockResolvedValueOnce({ query: 'after', answer: 'A2', references: [], message: 'ok', conversationId: 'server-conv-1' } as any);
    const user = userEvent.setup();
    const { unmount } = render(<AIAssistantPage />);

    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'first');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByText('A1');
    unmount();

    render(<AIAssistantPage />);
    await screen.findByText('A1');
    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'after');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByText('A2');

    expect(mockQuery).toHaveBeenLastCalledWith('after', 'ws-1', 'server-conv-1');
  });

  it('clears conversationId on New conversation', async () => {
    mockQuery
      .mockResolvedValueOnce({ query: 'first', answer: 'A1', references: [], message: 'ok', conversationId: 'server-conv-1' } as any)
      .mockResolvedValueOnce({ query: 'fresh', answer: 'A3', references: [], message: 'ok', conversationId: 'server-conv-2' } as any);
    const user = userEvent.setup();
    render(<AIAssistantPage />);

    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'first');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByText('A1');

    await user.click(screen.getByRole('button', { name: 'New conversation' }));
    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'fresh');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByText('A3');

    expect(mockQuery).toHaveBeenNthCalledWith(2, 'fresh', 'ws-1', undefined);
  });

  it('uses each conversation own id when switching', async () => {
    mockQuery
      .mockResolvedValueOnce({ query: 'conv-a', answer: 'A1', references: [], message: 'ok', conversationId: 'server-a' } as any)
      .mockResolvedValueOnce({ query: 'conv-b', answer: 'B1', references: [], message: 'ok', conversationId: 'server-b' } as any)
      .mockResolvedValueOnce({ query: 'a2', answer: 'A2', references: [], message: 'ok', conversationId: 'server-a' } as any);
    const user = userEvent.setup();
    render(<AIAssistantPage />);

    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'conv-a');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByText('A1');

    await user.click(screen.getByRole('button', { name: 'New conversation' }));
    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'conv-b');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByText('B1');

    await user.click(screen.getByRole('button', { name: /conv-a/i }));
    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'a2');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByText('A2');

    expect(mockQuery).toHaveBeenNthCalledWith(3, 'a2', 'ws-1', 'server-a');
  });

  it('starts a fresh conversation with visible notice on invalid conversation id', async () => {
    mockQuery
      .mockResolvedValueOnce({ query: 'first', answer: 'A1', references: [], message: 'ok', conversationId: 'server-stale' } as any)
      .mockRejectedValueOnce(new ApiRequestError('That AI conversation does not exist', 404, 'AI_CONVERSATION_NOT_FOUND'))
      .mockResolvedValueOnce({ query: 'second', answer: 'A2', references: [], message: 'ok', conversationId: 'server-fresh' } as any);
    const user = userEvent.setup();
    render(<AIAssistantPage />);

    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'first');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByText('A1');

    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'second');
    await user.click(screen.getByRole('button', { name: 'Send message' }));

    await screen.findByText('A2');
    expect(screen.getByText(/started a new conversation/i)).toBeInTheDocument();
    expect(mockQuery).toHaveBeenNthCalledWith(2, 'second', 'ws-1', 'server-stale');
    expect(mockQuery).toHaveBeenNthCalledWith(3, 'second', 'ws-1', undefined);
  });

});
