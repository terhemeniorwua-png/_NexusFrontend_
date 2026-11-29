/**
 * services/__tests__/ai.test.ts
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { analyzeText, approveAiAction, approveProposal, getProposal, queryAI, rejectProposal } from '../ai';

function ok(data: unknown, status = 200) {
  return new Response(JSON.stringify({ success: true, data }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('analyzeText', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('calls POST /ai/analyze with text and features', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      ok({ text: 'hello', suggestions: [], message: 'ok' }),
    );
    await analyzeText('hello world', ['GRAMMAR', 'SPELLING']);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/backend/ai/writing/analyze',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"features":["GRAMMAR","SPELLING"]'),
      }),
    );
  });
});

describe('queryAI', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('calls POST /ai/chat with query string', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      ok({ query: 'test', answer: null, references: [], message: 'ok' }),
    );
    await queryAI('What is PITERON?');
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/backend/ai/chat',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"query":"What is PITERON?"'),
      }),
    );
  });

  it('includes workspaceId when provided', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      ok({ query: 'test', answer: null, references: [], message: 'ok', conversationId: 'c1' }),
    );
    await queryAI('How many tasks?', 'ws-123');
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.workspaceId).toBe('ws-123');
  });

  it('sends conversationId when provided and returns it', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      ok({ answer: 'ok', references: [], conversationId: 'conv-1' }),
    );
    const res = await queryAI('follow up', 'ws-123', 'conv-1');
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.conversationId).toBe('conv-1');
    expect(res.conversationId).toBe('conv-1');
  });
});

describe('approveAiAction', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('calls POST /ai/actions/approve with approval data', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      ok({ actionType: 'CREATE_TASK', executed: false, message: 'ok' }),
    );
    await approveAiAction({
      workspaceId: 'ws-1',
      actionType: 'CREATE_TASK',
      payload: { title: 'New task' },
      approvedAt: new Date().toISOString(),
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/backend/ai/actions/approve',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"actionType":"CREATE_TASK"'),
      }),
    );
  });
});

describe('proposal routes', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('approveProposal calls approve then execute in order', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(ok({ id: 'p1', status: 'APPROVED' }))
      .mockResolvedValueOnce(ok({ id: 'p1', status: 'EXECUTED', executionResult: { projectId: 'proj-1' } }));

    const result = await approveProposal('p1');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/backend/ai/actions/proposals/p1/approve');
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/backend/ai/actions/proposals/p1/execute');
    expect((fetchMock.mock.calls[0]?.[1] as RequestInit).method).toBe('POST');
    expect((fetchMock.mock.calls[1]?.[1] as RequestInit).method).toBe('POST');
    expect(result.status).toBe('EXECUTED');
  });

  it('rejectProposal calls reject route', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      ok({ id: 'p1', status: 'REJECTED' }),
    );
    const result = await rejectProposal('p1');
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/backend/ai/actions/proposals/p1/reject',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(result.status).toBe('REJECTED');
  });

  it('getProposal calls proposal route', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      ok({ id: 'p1', status: 'EXECUTED' }),
    );
    const result = await getProposal('p1');
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/backend/ai/actions/proposals/p1',
      expect.objectContaining({ method: 'GET' }),
    );
    expect(result.status).toBe('EXECUTED');
  });

  it('queryAI passes through proposals array', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      ok({
        answer: 'ok',
        references: [],
        conversationId: 'c1',
        proposals: [{ id: 'p1', actionType: 'CREATE_PROJECT', summary: 's', payload: { name: 'N', key: 'K' }, status: 'PROPOSED', expiresAt: '2026-01-01T00:00:00.000Z' }],
      }),
    );
    const res = await queryAI('create project', 'ws-1');
    expect(res.proposals?.[0]?.actionType).toBe('CREATE_PROJECT');
  });
});
