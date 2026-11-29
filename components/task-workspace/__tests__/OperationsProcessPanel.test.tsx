import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from '@/lib/api';
import { OperationsProcessPanel } from '../OperationsProcessPanel';

const recurrenceMocks = vi.hoisted(() => ({
  getTaskRecurrence: vi.fn(),
  upsertTaskRecurrence: vi.fn(),
  deleteTaskRecurrence: vi.fn(),
  generateTaskRecurrence: vi.fn(),
}));

vi.mock('@/services/task-recurrence', () => ({
  getTaskRecurrence: recurrenceMocks.getTaskRecurrence,
  upsertTaskRecurrence: recurrenceMocks.upsertTaskRecurrence,
  deleteTaskRecurrence: recurrenceMocks.deleteTaskRecurrence,
  generateTaskRecurrence: recurrenceMocks.generateTaskRecurrence,
}));

const baseRule = {
  id: 'rule-1',
  taskId: 'task-1',
  frequency: 'WEEKLY' as const,
  interval: 1,
  daysOfWeek: [],
  dayOfMonth: null,
  endsAt: null,
  maxOccurrences: null,
  occurrenceCount: 2,
  nextRunAt: '2026-12-01T09:00:00.000Z',
  active: true,
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
};

function renderPanel(overrides: Partial<Parameters<typeof OperationsProcessPanel>[0]> = {}) {
  return render(
    <OperationsProcessPanel
      workspaceId="ws-1"
      projectId="project-1"
      taskId="task-1"
      dueDate="2026-11-30T00:00:00.000Z"
      assignees={[{ userId: 'u1', user: { id: 'u1', name: 'Alex', email: 'a@example.com' }, assignedBy: 'u2', createdAt: '' }]}
      canUpdate
      canCreate
      {...overrides}
    />,
  );
}

describe('OperationsProcessPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    recurrenceMocks.getTaskRecurrence.mockResolvedValue(null);
    recurrenceMocks.upsertTaskRecurrence.mockResolvedValue(baseRule);
    recurrenceMocks.deleteTaskRecurrence.mockResolvedValue({ taskId: 'task-1', deleted: true });
    recurrenceMocks.generateTaskRecurrence.mockResolvedValue({ id: 'task-2' });
  });

  it('shows read-only status and checklist link', async () => {
    renderPanel();
    expect(await screen.findByText('Process')).toBeInTheDocument();
    expect(screen.getByText('Alex')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /open project checklists/i })).toHaveAttribute(
      'href',
      '/app/projects/project-1/checklists',
    );
  });

  it('creates recurrence settings', async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText(/no recurrence rule configured/i);

    await user.selectOptions(screen.getByLabelText('Frequency'), 'DAILY');
    await user.clear(screen.getByLabelText('Interval'));
    await user.type(screen.getByLabelText('Interval'), '2');
    await user.click(screen.getByRole('button', { name: /save recurrence/i }));

    await waitFor(() => expect(recurrenceMocks.upsertTaskRecurrence).toHaveBeenCalled());
    expect(recurrenceMocks.upsertTaskRecurrence).toHaveBeenCalledWith('ws-1', 'project-1', 'task-1', expect.objectContaining({
      frequency: 'DAILY',
      interval: 2,
      active: true,
    }));
  });

  it('updates, deletes and generates recurrence', async () => {
    const user = userEvent.setup();
    recurrenceMocks.getTaskRecurrence.mockResolvedValue(baseRule);
    renderPanel();

    await screen.findByRole('button', { name: /remove recurrence/i });
    await user.click(screen.getByRole('button', { name: /save recurrence/i }));
    await waitFor(() => expect(recurrenceMocks.upsertTaskRecurrence).toHaveBeenCalled());

    await user.click(screen.getByRole('button', { name: /generate now/i }));
    await waitFor(() => expect(recurrenceMocks.generateTaskRecurrence).toHaveBeenCalledWith('ws-1', 'project-1', 'task-1'));

    await user.click(screen.getByRole('button', { name: /remove recurrence/i }));
    await waitFor(() => expect(recurrenceMocks.deleteTaskRecurrence).toHaveBeenCalledWith('ws-1', 'project-1', 'task-1'));
  });

  it('shows inline server errors and disables actions while pending', async () => {
    const user = userEvent.setup();
    recurrenceMocks.getTaskRecurrence.mockResolvedValue(baseRule);
    let rejectGenerate!: (reason?: unknown) => void;
    recurrenceMocks.generateTaskRecurrence.mockImplementation(() => new Promise((_resolve, reject) => { rejectGenerate = reject; }));
    renderPanel();

    await screen.findByRole('button', { name: /generate now/i });
    await user.click(screen.getByRole('button', { name: /generate now/i }));

    expect(screen.getByRole('button', { name: /save recurrence/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /remove recurrence/i })).toBeDisabled();

    rejectGenerate(new ApiRequestError('Not due', 409, 'RECURRENCE_NOT_DUE'));
    await screen.findByText('Not due');
  });

  it('hides actions the user cannot perform', async () => {
    recurrenceMocks.getTaskRecurrence.mockResolvedValue(baseRule);
    renderPanel({ canUpdate: false, canCreate: false });

    await screen.findByText(/current rule/i);
    expect(screen.queryByRole('button', { name: /save recurrence/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /remove recurrence/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /generate now/i })).not.toBeInTheDocument();
  });

  it('applies recurrence presets without saving and keeps next run', async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText(/no recurrence rule configured/i);

    const nextRun = screen.getByLabelText('Next run');
    await user.type(nextRun, '2026-12-15T09:30');

    await user.click(screen.getByRole('button', { name: 'Daily' }));
    expect(screen.getByLabelText('Frequency')).toHaveValue('DAILY');
    expect(screen.getByLabelText('Interval')).toHaveValue(1);

    await user.click(screen.getByRole('button', { name: 'Weekly' }));
    expect(screen.getByLabelText('Frequency')).toHaveValue('WEEKLY');
    expect(screen.getByLabelText('Interval')).toHaveValue(1);

    await user.click(screen.getByRole('button', { name: 'Monthly' }));
    expect(screen.getByLabelText('Frequency')).toHaveValue('MONTHLY');
    expect(screen.getByLabelText('Interval')).toHaveValue(1);

    await user.click(screen.getByRole('button', { name: 'Quarterly' }));
    expect(screen.getByLabelText('Frequency')).toHaveValue('MONTHLY');
    expect(screen.getByLabelText('Interval')).toHaveValue(3);

    expect(screen.getByLabelText('Next run')).toHaveValue('2026-12-15T09:30');
    expect(recurrenceMocks.upsertTaskRecurrence).not.toHaveBeenCalled();
  });
});
