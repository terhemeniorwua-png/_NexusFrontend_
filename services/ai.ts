/**
 * services/ai.ts
 *
 * PITERON AI service — covers the AI assistant (Phase 22), PITERON Write (Phase 23),
 * and AI action approval (Phase 24).
 *
 * All routes at /api/v1/ai, forwarded via /api/backend/ai
 *
 * ─── Verified backend contract (2026-11-08) ─────────────────────────────────
 *
 * POST /ai/analyze  (PITERON Write — Phase 23)
 *   body: { text: string, features: string[] }
 *   features: GRAMMAR | SPELLING | CLARITY | TONE | SUMMARY | REWRITE | TRANSLATION
 *   response: { text, suggestions, summary?, rewrite?, message }
 *   NOTE: currently returns a placeholder (AI service not yet connected)
 *
 * POST /ai/query  (AI Assistant — Phase 22)
 *   body: { query: string, workspaceId?: string, context?: string }
 *   response: { query, answer, references, message }
 *   NOTE: currently returns a placeholder (AI service not yet connected)
 *
 * POST /ai/actions/approve  (AI Action Approval — Phase 24)
 *   body: { workspaceId, actionType, payload, approvedAt }
 *   approvedAt: ISO timestamp within last 5 minutes
 *   response: { actionType, executed, message }
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { apiRequest } from '@/lib/api';
import { withAuthRetry } from '@/lib/with-auth-retry';

// ─── Types ────────────────────────────────────────────────────────────────────

export type AnalysisFeature =
  | 'GRAMMAR'
  | 'SPELLING'
  | 'CLARITY'
  | 'TONE'
  | 'SUMMARY'
  | 'REWRITE'
  | 'TRANSLATION';

export interface WritingSuggestion {
  id?: string;
  type: string;
  category?: string;
  severity?: 'INFO' | 'WARNING' | 'ERROR' | string;
  message?: string;
  original: string;
  suggestion: string;
  replacement?: string;
  explanation?: string;
  offset?: number;
  length?: number;
}

export interface AnalyzeTextResponse {
  text: string;
  sessionId?: string;
  suggestions: WritingSuggestion[];
  summary: string | null | undefined;
  rewrite: string | null | undefined;
  detectedTone?: string | null;
  message: string;
}

/**
 * An AI-proposed mutation returned with an assistant response. The backend AI
 * contract does not return this field yet; it is optional so the approval
 * surface works unchanged when the Python service starts proposing actions.
 */
export interface AiProposedAction {
  id: string;
  actionType: string;
  description: string;
  payload: Record<string, unknown>;
  proposedAt: string;
}

export type AiActionProposalStatus =
  | 'PROPOSED'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXECUTING'
  | 'EXECUTED'
  | 'FAILED'
  | 'CANCELLED'
  | 'EXPIRED';

export interface AiChatProposal {
  id: string;
  actionType: string;
  summary?: string | null;
  payload: Record<string, unknown>;
  status: AiActionProposalStatus;
  expiresAt: string;
}

export interface AiActionProposalRecord {
  id: string;
  workspaceId: string;
  actionType: string;
  status: AiActionProposalStatus;
  title: string | null;
  summary: string | null;
  payload: Record<string, unknown>;
  sourceReferences: unknown;
  expiresAt: string;
  approvedAt: string | null;
  rejectedAt: string | null;
  executedAt: string | null;
  executionResult: unknown;
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AiQueryResponse {
  query: string;
  answer: string | null;
  references: Array<{ id: string; type: string; title: string }>;
  message: string;
  conversationId?: string;
  proposedActions?: AiProposedAction[];
  proposals?: AiChatProposal[];
}

export interface AiActionApprovalInput {
  workspaceId: string;
  actionType: string;
  payload: Record<string, unknown>;
  approvedAt: string;
}

export interface AiActionApprovalResponse {
  actionType: string;
  executed: boolean;
  message: string;
}

/** Health of the in-process AI provider, reported by GET /ai/health. */
export interface AiHealthStatus {
  configured: boolean;
  status: 'up' | 'down';
  latencyMs: number;
  version?: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function authed<T>(path: string, options: RequestInit = {}): Promise<T> {
  return withAuthRetry(() => apiRequest<T>(path, { ...options, authenticated: true }));
}

// ─── API functions ────────────────────────────────────────────────────────────

/** Analyze text for writing assistance (PITERON Write). */
export async function analyzeText(
  text: string,
  features: AnalysisFeature[],
): Promise<AnalyzeTextResponse> {
  const supported = ['SPELLING', 'GRAMMAR', 'PUNCTUATION', 'CLARITY', 'VOCABULARY', 'TONE', 'STYLE'];
  const backendFeatures = features.filter((f) => supported.includes(f));
  const data = await authed<{
    sessionId?: string;
    suggestions: {
      id?: string;
      category: string;
      severity?: string;
      message?: string;
      original: string;
      replacement: string;
      offset?: number;
      length?: number;
      explanation?: string;
    }[];
    summary?: string | null;
    detectedTone?: string | null;
  }>('/ai/writing/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      ...(backendFeatures.length ? { features: backendFeatures } : {}),
    }),
  });
  return {
    text,
    sessionId: data.sessionId,
    suggestions: (data.suggestions ?? []).map((s) => ({
      id: s.id,
      type: s.category,
      category: s.category,
      severity: s.severity,
      message: s.message,
      original: s.original,
      suggestion: s.replacement,
      replacement: s.replacement,
      explanation: s.explanation ?? s.message,
      offset: s.offset,
      length: s.length,
    })),
    summary: data.summary ?? null,
    rewrite: null,
    detectedTone: data.detectedTone ?? null,
    message: 'ok',
  };
}

/** Send a query to the AI assistant. */
export async function queryAI(
  query: string,
  workspaceId?: string,
  conversationId?: string,
): Promise<AiQueryResponse> {
  const data = await authed<{
    answer: string;
    references: AiQueryResponse['references'];
    conversationId: string;
    proposedActions?: AiProposedAction[];
    proposals?: AiChatProposal[];
  }>('/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query,
      ...(workspaceId ? { workspaceId } : {}),
      ...(conversationId ? { conversationId } : {}),
    }),
  });
  return {
    query,
    answer: data.answer,
    references: data.references ?? [],
    message: 'ok',
    conversationId: data.conversationId,
    ...(data.proposedActions ? { proposedActions: data.proposedActions } : {}),
    ...(data.proposals ? { proposals: data.proposals } : {}),
  } as AiQueryResponse;
}

/** Probe the AI provider's health via GET /ai/health. */
export async function getAiHealth(): Promise<AiHealthStatus> {
  return authed<AiHealthStatus>('/ai/health', { method: 'GET' });
}

/** Submit an approved AI action for execution. */
export async function approveAiAction(
  input: AiActionApprovalInput,
): Promise<AiActionApprovalResponse> {
  return authed<AiActionApprovalResponse>('/ai/actions/approve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export async function getProposal(proposalId: string): Promise<AiActionProposalRecord> {
  return authed<AiActionProposalRecord>(`/ai/actions/proposals/${encodeURIComponent(proposalId)}`, {
    method: 'GET',
  });
}

export async function rejectProposal(
  proposalId: string,
  note?: string,
): Promise<AiActionProposalRecord> {
  return authed<AiActionProposalRecord>(`/ai/actions/proposals/${encodeURIComponent(proposalId)}/reject`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(note ? { note } : {}),
  });
}

export async function approveProposal(
  proposalId: string,
  note?: string,
): Promise<AiActionProposalRecord> {
  await authed<AiActionProposalRecord>(`/ai/actions/proposals/${encodeURIComponent(proposalId)}/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(note ? { note } : {}),
  });
  return authed<AiActionProposalRecord>(`/ai/actions/proposals/${encodeURIComponent(proposalId)}/execute`, {
    method: 'POST',
  });
}
