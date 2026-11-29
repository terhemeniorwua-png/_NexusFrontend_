export type InlineWritingState = 'unasked' | 'on' | 'off';

const KEY_PREFIX = 'piteron-inline-writing-v1';

function keyFor(userId?: string | null): string {
  return userId ? `${KEY_PREFIX}:${userId}` : KEY_PREFIX;
}

export function getInlineWritingState(userId?: string | null): InlineWritingState {
  if (typeof window === 'undefined') return 'unasked';
  try {
    const value = window.localStorage.getItem(keyFor(userId));
    if (value === 'on' || value === 'off' || value === 'unasked') return value;
  } catch {
    // ignore
  }
  return 'unasked';
}

export function setInlineWritingState(userId: string | null | undefined, state: InlineWritingState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(keyFor(userId), state);
    window.dispatchEvent(new CustomEvent('piteron-inline-writing-change', { detail: { userId: userId ?? null, state } }));
  } catch {
    // ignore
  }
}

export function subscribeInlineWritingState(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => listener();
  window.addEventListener('piteron-inline-writing-change', handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener('piteron-inline-writing-change', handler);
    window.removeEventListener('storage', handler);
  };
}
