import { apiRequest } from '@/lib/api';

export type TaskRecurrenceFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY';

export interface TaskRecurrenceRule {
  id: string;
  taskId: string;
  frequency: TaskRecurrenceFrequency;
  interval: number;
  daysOfWeek: number[];
  dayOfMonth: number | null;
  endsAt: string | null;
  maxOccurrences: number | null;
  occurrenceCount: number;
  nextRunAt: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertTaskRecurrenceInput {
  frequency: TaskRecurrenceFrequency;
  interval?: number;
  daysOfWeek?: number[];
  dayOfMonth?: number | null;
  endsAt?: string | null;
  maxOccurrences?: number | null;
  nextRunAt?: string | null;
  active?: boolean;
}

const recurrencePath = (workspaceId: string, projectId: string, taskId: string, suffix = '') =>
  `/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/recurrence${suffix}`;

export async function getTaskRecurrence(
  workspaceId: string,
  projectId: string,
  taskId: string,
): Promise<TaskRecurrenceRule | null> {
  try {
    return await apiRequest<TaskRecurrenceRule>(recurrencePath(workspaceId, projectId, taskId), {
      method: 'GET',
      authenticated: true,
    });
  } catch (error) {
    if (error && typeof error === 'object' && 'status' in error && (error as { status?: number }).status === 404) {
      return null;
    }
    throw error;
  }
}

export async function upsertTaskRecurrence(
  workspaceId: string,
  projectId: string,
  taskId: string,
  input: UpsertTaskRecurrenceInput,
): Promise<TaskRecurrenceRule> {
  return apiRequest<TaskRecurrenceRule>(recurrencePath(workspaceId, projectId, taskId), {
    method: 'PUT',
    authenticated: true,
    body: JSON.stringify(input),
  });
}

export async function deleteTaskRecurrence(
  workspaceId: string,
  projectId: string,
  taskId: string,
): Promise<{ taskId: string; deleted: boolean }> {
  return apiRequest<{ taskId: string; deleted: boolean }>(recurrencePath(workspaceId, projectId, taskId), {
    method: 'DELETE',
    authenticated: true,
  });
}

export async function generateTaskRecurrence(
  workspaceId: string,
  projectId: string,
  taskId: string,
): Promise<unknown> {
  return apiRequest<unknown>(recurrencePath(workspaceId, projectId, taskId, '/generate'), {
    method: 'POST',
    authenticated: true,
  });
}
