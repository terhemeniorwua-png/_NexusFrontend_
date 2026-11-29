import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { InlineWritingProvider } from './InlineWritingProvider';
import { ApiRequestError } from '@/lib/api';
import { analyzeText } from '@/services/ai';

vi.mock('@/services/ai', () => ({
  analyzeText: vi.fn(),
}));

vi.mock('@/providers/WorkspaceProvider', () => ({
  useWorkspaceContext: () => ({ user: { id: 'u1' } }),
}));

const mockAnalyzeText = vi.mocked(analyzeText);

function setup(ui: ReactNode) {
  return render(<InlineWritingProvider>{ui}</InlineWritingProvider>);
}

describe('InlineWritingProvider', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    mockAnalyzeText.mockReset();
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it('unasked state sends no request', async () => {
    setup(<input aria-label="Name" />);
    const input = screen.getByLabelText('Name') as HTMLInputElement;
    input.focus();
    fireEvent.change(input, { target: { value: 'helloo' } });
    await act(async () => { vi.advanceTimersByTime(2000); });
    expect(mockAnalyzeText).not.toHaveBeenCalled();
  });

  it('prompt appears once; Not now persists', async () => {
    setup(<div><input aria-label="A" /><input aria-label="B" /></div>);
    const a = screen.getByLabelText('A') as HTMLInputElement;
    a.focus();
    fireEvent.change(a, { target: { value: 'helloo' } });
    expect(screen.getByRole('dialog', { name: 'Inline writing check' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(localStorage.getItem('piteron-inline-writing-v1:u1')).toBe('off');

    const b = screen.getByLabelText('B') as HTMLInputElement;
    b.focus();
    fireEvent.change(b, { target: { value: 'helloo' } });
    expect(screen.queryByRole('dialog', { name: 'Inline writing check' })).not.toBeInTheDocument();
  });

  it('on state triggers one debounced request', async () => {
    localStorage.setItem('piteron-inline-writing-v1:u1', 'on');
    mockAnalyzeText.mockResolvedValue({ text: 'helloo', suggestions: [], summary: null, rewrite: null, message: 'ok' } as unknown as Awaited<ReturnType<typeof analyzeText>>);
    setup(<input aria-label="Name" />);
    const input = screen.getByLabelText('Name') as HTMLInputElement;
    input.focus();
    fireEvent.change(input, { target: { value: 'helloo' } });
    await act(async () => { vi.advanceTimersByTime(1499); });
    expect(mockAnalyzeText).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(2); });
    expect(mockAnalyzeText).toHaveBeenCalledTimes(1);
    expect(mockAnalyzeText).toHaveBeenCalledWith('helloo', ['SPELLING', 'GRAMMAR']);
  });

  it('excluded field types send nothing', async () => {
    localStorage.setItem('piteron-inline-writing-v1:u1', 'on');
    setup(<div><input aria-label="Pwd" type="password" /><input aria-label="Email" type="email" /></div>);
    const pwd = screen.getByLabelText('Pwd') as HTMLInputElement;
    const email = screen.getByLabelText('Email') as HTMLInputElement;
    pwd.focus();
    fireEvent.change(pwd, { target: { value: 'helloo' } });
    email.focus();
    fireEvent.change(email, { target: { value: 'helloo' } });
    await act(async () => { vi.advanceTimersByTime(2000); });
    expect(mockAnalyzeText).not.toHaveBeenCalled();
  });

  it('maps offsets to ranges and Accept updates value and change handler', async () => {
    localStorage.setItem('piteron-inline-writing-v1:u1', 'on');
    const onChange = vi.fn();
    mockAnalyzeText.mockResolvedValue({
      text: 'helloo world',
      suggestions: [{ id: '1', type: 'SPELLING', category: 'SPELLING', original: 'helloo', suggestion: 'hello', replacement: 'hello', offset: 0, length: 6, explanation: 'Typo' }],
      summary: null,
      rewrite: null,
      message: 'ok',
    } as unknown as Awaited<ReturnType<typeof analyzeText>>);
    setup(<input aria-label="Name" onChange={onChange} />);
    const input = screen.getByLabelText('Name') as HTMLInputElement;
    input.focus();
    fireEvent.change(input, { target: { value: 'helloo world' } });
    input.focus();
    await act(async () => { vi.advanceTimersByTime(1600); });
    expect(mockAnalyzeText).toHaveBeenCalled();
    const mark = document.querySelector('[data-piteron-suggestion="1"]') as HTMLElement;
    expect(mark).toBeTruthy();
    expect(mark.textContent).toBe('helloo');
    fireEvent.mouseDown(mark);
    fireEvent.click(mark);
    expect(screen.getByRole('dialog', { name: 'Writing suggestion' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    expect(input.value).toBe('hello world');
    expect(onChange).toHaveBeenCalled();
  });

  it('edits recompute underlines', async () => {
    localStorage.setItem('piteron-inline-writing-v1:u1', 'on');
    mockAnalyzeText
      .mockResolvedValueOnce({
        text: 'helloo',
        suggestions: [{ id: '1', type: 'SPELLING', category: 'SPELLING', original: 'helloo', suggestion: 'hello', offset: 0, length: 6 }],
        summary: null, rewrite: null, message: 'ok',
      } as unknown as Awaited<ReturnType<typeof analyzeText>>)
      .mockResolvedValueOnce({ text: 'hello', suggestions: [], summary: null, rewrite: null, message: 'ok' } as unknown as Awaited<ReturnType<typeof analyzeText>>);
    setup(<input aria-label="Name" />);
    const input = screen.getByLabelText('Name') as HTMLInputElement;
    input.focus();
    fireEvent.change(input, { target: { value: 'helloo' } });
    await act(async () => { vi.advanceTimersByTime(1600); });
    expect(mockAnalyzeText).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-piteron-suggestion="1"]')).toBeTruthy();
    fireEvent.change(input, { target: { value: 'hello' } });
    await act(async () => { vi.advanceTimersByTime(1600); });
    expect(document.querySelector('[data-piteron-suggestion="1"]')).toBeFalsy();
  });

  it('ignores stale requests', async () => {
    localStorage.setItem('piteron-inline-writing-v1:u1', 'on');
    let resolveFirst: (v: Awaited<ReturnType<typeof analyzeText>>) => void = () => {};
    mockAnalyzeText
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValueOnce({ text: 'good', suggestions: [], summary: null, rewrite: null, message: 'ok' } as unknown as Awaited<ReturnType<typeof analyzeText>>);
    setup(<input aria-label="Name" />);
    const input = screen.getByLabelText('Name') as HTMLInputElement;
    input.focus();
    fireEvent.change(input, { target: { value: 'helloo' } });
    await act(async () => { vi.advanceTimersByTime(1600); });
    fireEvent.change(input, { target: { value: 'good' } });
    await act(async () => { vi.advanceTimersByTime(1600); });
    await act(async () => { resolveFirst({ text: 'helloo', suggestions: [{ id: 'stale', type: 'SPELLING', category: 'SPELLING', original: 'helloo', suggestion: 'hello', offset: 0, length: 6 }], summary: null, rewrite: null, message: 'ok' }); });
    expect(document.querySelector('[data-piteron-suggestion="stale"]')).toBeFalsy();
  });

  it('AI unavailable fails silently', async () => {
    localStorage.setItem('piteron-inline-writing-v1:u1', 'on');
    mockAnalyzeText.mockRejectedValue(new ApiRequestError('AI unavailable', 503, 'AI_NOT_CONFIGURED'));
    setup(<input aria-label="Name" />);
    const input = screen.getByLabelText('Name') as HTMLInputElement;
    input.focus();
    fireEvent.change(input, { target: { value: 'helloo' } });
    await act(async () => { vi.advanceTimersByTime(1600); });
    expect(screen.queryByText(/AI unavailable/i)).not.toBeInTheDocument();
    expect(document.querySelector('[role="alert"]')).toBeFalsy();
  });
});
