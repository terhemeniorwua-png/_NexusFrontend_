import type { TaskRecurrenceFrequency } from '@/services/task-recurrence';
import type { FormFieldInput } from '@/services/forms';

export const RECURRENCE_PRESETS: Array<{
  id: 'daily' | 'weekly' | 'monthly' | 'quarterly';
  label: string;
  frequency: TaskRecurrenceFrequency;
  interval: number;
}> = [
  { id: 'daily', label: 'Daily', frequency: 'DAILY', interval: 1 },
  { id: 'weekly', label: 'Weekly', frequency: 'WEEKLY', interval: 1 },
  { id: 'monthly', label: 'Monthly', frequency: 'MONTHLY', interval: 1 },
  { id: 'quarterly', label: 'Quarterly', frequency: 'MONTHLY', interval: 3 },
];

export const OPERATIONS_REQUEST_FORM_TEMPLATE = {
  id: 'operations-request',
  label: 'Operations request',
  title: 'Operations request',
  description: 'Submit an operations request for review and follow-up.',
  fields: [
    {
      label: 'Requester name',
      type: 'TEXT',
      required: true,
      placeholder: 'Your name',
    },
    {
      label: 'Request type',
      type: 'SELECT',
      required: true,
      options: ['Access', 'Equipment', 'Maintenance', 'Process change', 'Other'],
    },
    {
      label: 'Priority',
      type: 'SELECT',
      required: true,
      options: ['Low', 'Medium', 'High', 'Urgent'],
    },
    {
      label: 'Details',
      type: 'TEXTAREA',
      required: true,
      placeholder: 'Describe the request, context, and expected outcome',
    },
    {
      label: 'Due date',
      type: 'DATE',
      required: false,
    },
  ] satisfies Array<Omit<FormFieldInput, 'position'>>,
};

export type AutomationPreset = {
  id: string;
  label: string;
  description: string;
  name: string;
  trigger: string;
  action: string;
  actionConfig: Record<string, string>;
  enabled: boolean;
};

export const OPERATIONS_AUTOMATION_PRESETS: AutomationPreset[] = [
  {
    id: 'ops-overdue-notify',
    label: 'Notify on overdue task',
    description: 'Send a notification when a task passes its due date.',
    name: 'Overdue task reminder',
    trigger: 'EVENT_TASK_DUE_DATE_PASSED',
    action: 'SEND_NOTIFICATION',
    actionConfig: {
      userIds: '',
      title: 'Task is overdue',
      body: 'A task has passed its due date and needs attention.',
    },
    enabled: false,
  },
  {
    id: 'ops-form-submission-notify',
    label: 'Notify on form submission',
    description: 'Send a notification when an operations request form is submitted.',
    name: 'Form submission notification',
    trigger: 'EVENT_FORM_SUBMITTED',
    action: 'SEND_NOTIFICATION',
    actionConfig: {
      userIds: '',
      title: 'New form submission received',
      body: 'A new form submission was received. Review it and follow up as needed.',
    },
    enabled: false,
  },
  {
    id: 'ops-task-created-assign',
    label: 'Assign on new task',
    description: 'Assign users when a new task is created.',
    name: 'Assign new task',
    trigger: 'EVENT_TASK_CREATED',
    action: 'ASSIGN',
    actionConfig: {
      userIds: '',
    },
    enabled: false,
  },
];
