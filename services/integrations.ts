/**
 * services/integrations.ts
 *
 * Integrations management service for PITERON.
 * Routes are mounted at /api/v1/integrations and proxied via /api/backend/integrations.
 */

import { apiRequest } from '@/lib/api';
import { withAuthRetry } from '@/lib/with-auth-retry';

// ─── Types ────────────────────────────────────────────────────────────────────

export type IntegrationProvider =
  | 'GOOGLE_DRIVE'
  | 'ONEDRIVE'
  | 'DROPBOX'
  | 'GMAIL'
  | 'OUTLOOK'
  | 'SLACK'
  | 'GITHUB'
  | 'GITLAB'
  | 'GOOGLE_CALENDAR'
  | 'OUTLOOK_CALENDAR';

export type IntegrationStatus = 'ACTIVE' | 'ERROR' | 'DISCONNECTED';
export type IntegrationSyncStatus = 'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'FAILED';

export interface IntegrationSummary {
  id: string;
  provider: IntegrationProvider;
  status: IntegrationStatus;
  enabled?: boolean;
  workspaceId: string | null;
  externalEmail: string | null;
  scopes: string[];
  lastError?: string | null;
  lastRefreshedAt?: string | null;
  lastSyncedAt?: string | null;
  config?: Record<string, unknown> | null;
  createdAt: string;
}

export interface GoogleCalendarChannel {
  id: string;
  name: string;
}

export interface SlackChannel {
  id: string;
  name: string;
}

export async function listGoogleCalendarChannels(workspaceId: string): Promise<GoogleCalendarChannel[]> {
  const result = await authed<GoogleCalendarChannel[]>(`/integrations/google-calendar/channels?workspaceId=${encodeURIComponent(workspaceId)}`);
  return Array.isArray(result) ? result : [];
}

export async function listSlackChannels(workspaceId: string): Promise<SlackChannel[]> {
  const result = await authed<SlackChannel[]>(`/integrations/slack/channels?workspaceId=${encodeURIComponent(workspaceId)}`);
  return Array.isArray(result) ? result : [];
}

export interface IntegrationSyncJob {
  id: string;
  integrationId: string;
  status: IntegrationSyncStatus;
  attempts?: number;
  maxRetries?: number;
  lastError?: string | null;
  nextAttemptAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
}

export interface IntegrationStatusResponse {
  integration?: IntegrationSummary;
  lastSyncedAt?: string | null;
  lastError?: string | null;
  syncState?: unknown;
  jobs?: IntegrationSyncJob[];
  [key: string]: unknown;
}

function authed<T>(path: string, options: RequestInit = {}): Promise<T> {
  return withAuthRetry(() => apiRequest<T>(path, { ...options, authenticated: true }));
}

function unwrapUrl(data: unknown): string {
  if (data && typeof data === 'object' && 'url' in data && typeof (data as { url: unknown }).url === 'string') {
    return (data as { url: string }).url;
  }
  throw new Error('The server did not return an authorization URL.');
}

// ─── List / Status / Updates ──────────────────────────────────────────────────

export async function listIntegrations(workspaceId?: string): Promise<IntegrationSummary[]> {
  const params = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : '';
  const result = await authed<IntegrationSummary[]>(`/integrations${params}`);
  return Array.isArray(result) ? result : [];
}

export async function getIntegrationStatus(integrationId: string): Promise<IntegrationStatusResponse> {
  const result = await authed<IntegrationStatusResponse>(`/integrations/${encodeURIComponent(integrationId)}/status`);
  return result && typeof result === 'object' ? result : {};
}

export async function getIntegrationSyncStatus(integrationId: string): Promise<{
  status: IntegrationStatus;
  lastSyncedAt: string | null;
  lastError: string | null;
  reconnectRequired: boolean;
}> {
  const result = await authed<{
    status: IntegrationStatus;
    lastSyncedAt: string | null;
    lastError: string | null;
    reconnectRequired: boolean;
}>(`/integrations/${encodeURIComponent(integrationId)}/sync-status`);
  return result && typeof result === 'object' ? result : {
    status: 'DISCONNECTED' as IntegrationStatus,
    lastSyncedAt: null,
    lastError: null,
    reconnectRequired: false,
  };
}

export async function triggerIntegrationSync(integrationId: string, immediate = true): Promise<{
  jobId: string;
  status: IntegrationSyncStatus;
}> {
  const result = await authed<{
    jobId: string;
    status: IntegrationSyncStatus;
}>(`/integrations/${encodeURIComponent(integrationId)}/sync-now`, {
  method: 'POST',
  body: JSON.stringify({ immediate }),
});
  return result && typeof result === 'object' ? result : { jobId: '', status: 'FAILED' };
}

export async function updateSlackEventNotifications(integrationId: string, channelId: string, addEvents: string[], removeEvents: string[]): Promise<{
  channelId: string;
  eventTypes: string[];
  added: string[];
  removed: string[];
}> {
  const result = await authed<{
    channelId: string;
    eventTypes: string[];
    added: string[];
    removed: string[];
}>(`/integrations/${encodeURIComponent(integrationId)}/events`, {
  method: 'POST',
  body: JSON.stringify({ channelId, addEvents, removeEvents }),
});
  return result && typeof result === 'object' ? result : { channelId, eventTypes: [], added: [], removed: [] };
}

export async function updateIntegration(
  integrationId: string,
  input: { enabled?: boolean; config?: Record<string, unknown> },
): Promise<IntegrationSummary> {
  return authed<IntegrationSummary>(`/integrations/${encodeURIComponent(integrationId)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export async function queueIntegrationSync(integrationId: string): Promise<IntegrationSyncJob> {
  return authed<IntegrationSyncJob>(`/integrations/${encodeURIComponent(integrationId)}/sync`, {
    method: 'POST',
  });
}

export async function listIntegrationSyncJobs(integrationId: string, limit = 25): Promise<IntegrationSyncJob[]> {
  const q = `?limit=${encodeURIComponent(String(limit))}`;
  const result = await authed<IntegrationSyncJob[]>(`/integrations/${encodeURIComponent(integrationId)}/sync-jobs${q}`);
  return Array.isArray(result) ? result : [];
}

export async function retryIntegrationSyncJob(integrationId: string, jobId: string): Promise<IntegrationSyncJob> {
  return authed<IntegrationSyncJob>(
    `/integrations/${encodeURIComponent(integrationId)}/sync-jobs/${encodeURIComponent(jobId)}/retry`,
    { method: 'POST' },
  );
}

// ─── Connect / Disconnect ─────────────────────────────────────────────────────

export interface ConnectIntegrationInput {
  provider: IntegrationProvider;
  workspaceId?: string;
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAt?: string;
  scopes?: string[];
  externalUserId?: string;
  externalEmail?: string;
}

/** POST /integrations — direct token connect for providers without dedicated OAuth in UI. */
export async function connectIntegration(input: ConnectIntegrationInput): Promise<IntegrationSummary> {
  return authed<IntegrationSummary>('/integrations', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function disconnectIntegration(integrationId: string): Promise<void> {
  await authed(`/integrations/${encodeURIComponent(integrationId)}`, { method: 'DELETE' });
}

// ─── Slack member (personal) connection ──────────────────────────────────────

export type SlackMeStatus = 'NOT_LINKED' | 'LINKED' | 'WORKSPACE_NOT_CONNECTED';

export interface SlackMeResponse {
  status: SlackMeStatus;
  linked: boolean;
  workspaceConnected: boolean;
  slackUserId?: string | null;
  slackTeamId?: string | null;
  slackTeamName?: string | null;
  slackEmail?: string | null;
}

export async function getSlackMe(workspaceId: string): Promise<SlackMeResponse> {
  const result = await authed<SlackMeResponse>(
    `/integrations/slack/me?workspaceId=${encodeURIComponent(workspaceId)}`,
  );
  const linked = result?.status === 'LINKED' || result?.linked === true;
  const workspaceConnected =
    result?.workspaceConnected === true || result?.status !== 'WORKSPACE_NOT_CONNECTED';
  return {
    status:
      result?.status === 'WORKSPACE_NOT_CONNECTED'
        ? 'WORKSPACE_NOT_CONNECTED'
        : linked
          ? 'LINKED'
          : 'NOT_LINKED',
    linked,
    workspaceConnected,
    slackUserId: result?.slackUserId ?? null,
    slackTeamId: result?.slackTeamId ?? null,
    slackTeamName: result?.slackTeamName ?? null,
    slackEmail: result?.slackEmail ?? null,
  };
}

export async function connectSlackMe(workspaceId: string): Promise<string> {
  return unwrapUrl(
    await authed(
      `/integrations/slack/me/connect?workspaceId=${encodeURIComponent(workspaceId)}`,
    ),
  );
}

export async function disconnectSlackMe(workspaceId: string): Promise<void> {
  await authed(`/integrations/slack/me?workspaceId=${encodeURIComponent(workspaceId)}`, {
    method: 'DELETE',
  });
}

// ─── OAuth Authorize URLs ─────────────────────────────────────────────────────
// Workspace-scoped providers require workspaceId. Callbacks redirect to the frontend integrations page.

export async function getSlackAuthorizeUrl(workspaceId: string): Promise<string> {
  return unwrapUrl(await authed(`/integrations/slack/authorize?workspaceId=${encodeURIComponent(workspaceId)}`));
}

export async function getGoogleDriveAuthorizeUrl(workspaceId: string): Promise<string> {
  return unwrapUrl(await authed(`/integrations/google-drive/authorize?workspaceId=${encodeURIComponent(workspaceId)}`));
}

export async function getDropboxAuthorizeUrl(workspaceId: string): Promise<string> {
  return unwrapUrl(await authed(`/integrations/dropbox/authorize?workspaceId=${encodeURIComponent(workspaceId)}`));
}

export async function getGmailAuthorizeUrl(workspaceId?: string): Promise<string> {
  const params = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : '';
  return unwrapUrl(await authed(`/integrations/gmail/authorize${params}`));
}

/** Workspace-scoped GitHub integration OAuth (per backend feat/integrations-import). */
export async function getGithubAuthorizeUrl(workspaceId?: string): Promise<string> {
  const params = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : '';
  return unwrapUrl(await authed(`/integrations/github/authorize${params}`));
}

/** Workspace-scoped Google Calendar integration OAuth. */
export async function getGoogleCalendarAuthorizeUrl(workspaceId?: string): Promise<string> {
  const params = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : '';
  return unwrapUrl(await authed(`/integrations/google-calendar/authorize${params}`));
}

export async function getOutlookCalendarAuthorizeUrl(): Promise<string> {
  return unwrapUrl(await authed('/integrations/outlook-calendar/authorize'));
}

export async function getOneDriveAuthorizeUrl(): Promise<string> {
  return unwrapUrl(await authed('/integrations/onedrive/authorize'));
}

export async function getOutlookMailAuthorizeUrl(): Promise<string> {
  return unwrapUrl(await authed('/integrations/outlook-mail/authorize'));
}

// ─── UI helpers ───────────────────────────────────────────────────────────────

export function integrationNeedsReconnect(integration: Pick<IntegrationSummary, 'status' | 'lastError'>): boolean {
  if (integration.status === 'ERROR') return true;
  const err = (integration.lastError ?? '').toLowerCase();
  return /token|auth|invalid|expired|revoked|unauthor/i.test(err);
}

export function getIntegrationConfigString(integration: IntegrationSummary, key: string): string {
  const value = integration.config?.[key];
  return typeof value === 'string' ? value : '';
}
