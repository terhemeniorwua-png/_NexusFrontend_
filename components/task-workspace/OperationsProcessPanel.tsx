'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { ApiRequestError } from '@/lib/api';
import {
  deleteTaskRecurrence,
  generateTaskRecurrence,
  getTaskRecurrence,
  upsertTaskRecurrence,
  type TaskRecurrenceFrequency,
  type TaskRecurrenceRule,
} from '@/services/task-recurrence';
import { RECURRENCE_PRESETS } from '@/lib/ops-starter';
import type { TaskAssignee } from '@/services/tasks';

function toDatetimeLocal(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fromDatetimeLocal(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function formatDate(value: string | null | undefined): string {
  if (!value) return 'Not set';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not set';
  return date.toLocaleString();
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiRequestError && error.message) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

type RecurrenceForm = {
  frequency: TaskRecurrenceFrequency;
  interval: string;
  nextRunAt: string;
  active: boolean;
};

const DEFAULT_FORM: RecurrenceForm = {
  frequency: 'WEEKLY',
  interval: '1',
  nextRunAt: '',
  active: true,
};

export function OperationsProcessPanel({
  workspaceId,
  projectId,
  taskId,
  dueDate,
  assignees,
  canUpdate,
  canCreate,
}: {
  workspaceId: string;
  projectId: string;
  taskId: string;
  dueDate: string | null;
  assignees: TaskAssignee[];
  canUpdate: boolean;
  canCreate: boolean;
}) {
  const [rule, setRule] = useState<TaskRecurrenceRule | null>(null);
  const [form, setForm] = useState<RecurrenceForm>(DEFAULT_FORM);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [lastGeneratedAt, setLastGeneratedAt] = useState<string | null>(null);

  const applyRule = useCallback((nextRule: TaskRecurrenceRule | null) => {
    setRule(nextRule);
    if (!nextRule) {
      setForm(DEFAULT_FORM);
      return;
    }
    setForm({
      frequency: nextRule.frequency,
      interval: String(nextRule.interval ?? 1),
      nextRunAt: toDatetimeLocal(nextRule.nextRunAt),
      active: nextRule.active,
    });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const nextRule = await getTaskRecurrence(workspaceId, projectId, taskId);
      applyRule(nextRule);
    } catch (error) {
      setLoadError(errorMessage(error, 'Failed to load recurrence settings.'));
    } finally {
      setLoading(false);
    }
  }, [workspaceId, projectId, taskId, applyRule]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial async load
    void load();
  }, [load]);

  const assigneeLabel = useMemo(() => {
    if (assignees.length === 0) return 'Unassigned';
    return assignees.map((a) => a.user.name).join(', ');
  }, [assignees]);

  const busy = saving || generating || deleting;

  const handleSave = async () => {
    setSaveError(null);
    const interval = Number(form.interval);
    if (!Number.isInteger(interval) || interval < 1 || interval > 365) {
      setSaveError('Interval must be a whole number between 1 and 365.');
      return;
    }
    const nextRunAt = fromDatetimeLocal(form.nextRunAt);
    if (form.nextRunAt && !nextRunAt) {
      setSaveError('Next run must be a valid date and time.');
      return;
    }
    setSaving(true);
    try {
      const saved = await upsertTaskRecurrence(workspaceId, projectId, taskId, {
        frequency: form.frequency,
        interval,
        nextRunAt,
        active: form.active,
      });
      applyRule(saved);
    } catch (error) {
      setSaveError(errorMessage(error, 'Failed to save recurrence settings.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setDeleteError(null);
    setDeleting(true);
    try {
      await deleteTaskRecurrence(workspaceId, projectId, taskId);
      applyRule(null);
    } catch (error) {
      setDeleteError(errorMessage(error, 'Failed to delete recurrence settings.'));
    } finally {
      setDeleting(false);
    }
  };

  const handleGenerate = async () => {
    setGenerateError(null);
    setGenerating(true);
    try {
      await generateTaskRecurrence(workspaceId, projectId, taskId);
      setLastGeneratedAt(new Date().toISOString());
      await load();
    } catch (error) {
      setGenerateError(errorMessage(error, 'Failed to generate recurrence instance.'));
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <h2 className="text-base font-semibold text-[var(--color-text-primary)]">Process</h2>
        <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
          Manage recurrence for this operations task.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-secondary)]">Status</p>
            <dl className="mt-2 space-y-1 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-[var(--color-text-secondary)]">Due date</dt><dd>{formatDate(dueDate)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-[var(--color-text-secondary)]">Assignee</dt><dd className="text-right">{assigneeLabel}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-[var(--color-text-secondary)]">Last generated</dt><dd>{lastGeneratedAt ? formatDate(lastGeneratedAt) : (rule ? `${rule.occurrenceCount} occurrence(s)` : 'None')}</dd></div>
            </dl>
          </div>

          <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-secondary)]">Checklists</p>
            <p className="mt-2 text-sm text-[var(--color-text-secondary)]">
              Use project checklists for runbook steps.
            </p>
            <Link
              href={`/app/projects/${encodeURIComponent(projectId)}/checklists`}
              className="mt-2 inline-block text-sm text-[var(--color-primary)] hover:underline"
            >
              Open project checklists
            </Link>
          </div>
        </div>
      </Card>

      <Card className="p-4">
        <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">Recurrence settings</h3>

        {loading ? <p className="mt-3 text-sm text-[var(--color-text-secondary)]">Loading recurrence settings...</p> : null}
        {loadError ? <Alert variant="error" className="mt-3">{loadError}</Alert> : null}

        {!loading ? (
          <div className="mt-4 space-y-4">
            <div>
              <p className="text-sm font-medium text-[var(--color-text-primary)]">Presets</p>
              <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
                Fill frequency and interval. Nothing is saved until you click Save.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {RECURRENCE_PRESETS.map((preset) => (
                  <Button
                    key={preset.id}
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={!canUpdate || busy}
                    onClick={() =>
                      setForm((current) => ({
                        ...current,
                        frequency: preset.frequency,
                        interval: String(preset.interval),
                      }))
                    }
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Select
                id="task-recurrence-frequency"
                label="Frequency"
                value={form.frequency}
                onChange={(e) => setForm((current) => ({ ...current, frequency: e.target.value as TaskRecurrenceFrequency }))}
                options={[
                  { value: 'DAILY', label: 'Daily' },
                  { value: 'WEEKLY', label: 'Weekly' },
                  { value: 'MONTHLY', label: 'Monthly' },
                ]}
                disabled={!canUpdate || busy}
              />
              <Input
                id="task-recurrence-interval"
                label="Interval"
                type="number"
                min={1}
                max={365}
                value={form.interval}
                onChange={(e) => setForm((current) => ({ ...current, interval: e.target.value }))}
                disabled={!canUpdate || busy}
              />
            </div>

            <Input
              id="task-recurrence-next-run"
              label="Next run"
              type="datetime-local"
              value={form.nextRunAt}
              onChange={(e) => setForm((current) => ({ ...current, nextRunAt: e.target.value }))}
              disabled={!canUpdate || busy}
            />

            <label className="flex items-center gap-2 text-sm text-[var(--color-text-primary)]">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm((current) => ({ ...current, active: e.target.checked }))}
                disabled={!canUpdate || busy}
              />
              Recurrence enabled
            </label>

            {saveError ? <Alert variant="error">{saveError}</Alert> : null}
            {deleteError ? <Alert variant="error">{deleteError}</Alert> : null}
            {generateError ? <Alert variant="error">{generateError}</Alert> : null}

            <div className="flex flex-wrap gap-2">
              {canUpdate ? (
                <Button size="sm" variant="primary" onClick={() => { void handleSave(); }} loading={saving} disabled={busy}>
                  Save recurrence
                </Button>
              ) : null}
              {canUpdate && rule ? (
                <Button size="sm" variant="secondary" onClick={() => { void handleDelete(); }} loading={deleting} disabled={busy}>
                  Remove recurrence
                </Button>
              ) : null}
              {canCreate ? (
                <Button size="sm" variant="secondary" onClick={() => { void handleGenerate(); }} loading={generating} disabled={busy || !rule}>
                  Generate now
                </Button>
              ) : null}
            </div>

            {!rule ? (
              <p className="text-sm text-[var(--color-text-secondary)]">
                No recurrence rule configured for this task.
              </p>
            ) : (
              <p className="text-sm text-[var(--color-text-secondary)]">
                Current rule: {rule.frequency.toLowerCase()} every {rule.interval}, {rule.active ? 'enabled' : 'disabled'}, next run {formatDate(rule.nextRunAt)}.
              </p>
            )}
          </div>
        ) : null}
      </Card>
    </div>
  );
}
