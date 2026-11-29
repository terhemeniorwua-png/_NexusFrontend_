'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/Button';
import { ApiRequestError } from '@/lib/api';
import {
  getInlineWritingState,
  setInlineWritingState,
  subscribeInlineWritingState,
  type InlineWritingState,
} from '@/lib/inline-writing';
import { useWorkspaceContext } from '@/providers/WorkspaceProvider';
import { analyzeText, type WritingSuggestion } from '@/services/ai';

const DEBOUNCE_MS = 1500;
const MIN_CHARS = 4;
const MAX_TEXT_LENGTH = 50_000;
const EXCLUDED_TYPES = new Set(['password', 'email', 'url', 'number', 'search', 'tel', 'hidden']);
const CREDENTIAL_AUTOCOMPLETE = /^(name|honorific-prefix|given-name|additional-name|family-name|honorific-suffix|nickname|email|username|new-password|current-password|one-time-code|organization-title|organization|street-address|address-line1|address-line2|address-line3|address-level4|address-level3|address-level2|address-level1|country|country-name|postal-code|cc-name|cc-given-name|cc-additional-name|cc-family-name|cc-number|cc-exp|cc-exp-month|cc-exp-year|cc-csc|cc-type|transaction-currency|transaction-amount|language|bday|bday-day|bday-month|bday-year|sex|tel|tel-country-code|tel-national|tel-area-code|tel-local|tel-extension|impp|url|photo)$/i;

type EligibleField = HTMLInputElement | HTMLTextAreaElement;

interface ActiveSuggestion extends WritingSuggestion {
  offset: number;
  length: number;
  key: string;
}

interface PopoverState {
  field: EligibleField;
  suggestion: ActiveSuggestion;
  rect: DOMRect;
}

function isEligibleField(target: EventTarget | null): target is EligibleField {
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return false;
  if (target.disabled || target.readOnly) return false;
  if (target.dataset.piteronCheck === 'off') return false;
  if (target instanceof HTMLInputElement) {
    const type = (target.type || 'text').toLowerCase();
    if (EXCLUDED_TYPES.has(type)) return false;
  }
  const autocomplete = (target.getAttribute('autocomplete') || '').toLowerCase().trim();
  if (autocomplete && CREDENTIAL_AUTOCOMPLETE.test(autocomplete)) return false;
  // Also exclude common otp/card tokens inside autocomplete attribute lists
  if (autocomplete.includes('one-time-code') || autocomplete.includes('cc-') || autocomplete.includes('password')) return false;
  if ((target.value ?? '').trim().length < MIN_CHARS) return false;
  return true;
}

function shouldCheckText(text: string): boolean {
  return text.trim().length >= MIN_CHARS;
}

function suggestionKey(s: WritingSuggestion, index: number): string {
  if (s.id) return s.id;
  return `${s.offset ?? 0}:${s.length ?? 0}:${s.original}:${s.suggestion}:${index}`;
}

function normalizeSuggestions(input: WritingSuggestion[], text: string): ActiveSuggestion[] {
  const out: ActiveSuggestion[] = [];
  for (let i = 0; i < input.length; i += 1) {
    const s = input[i];
    const offset = typeof s.offset === 'number' ? s.offset : -1;
    const length = typeof s.length === 'number' ? s.length : -1;
    if (offset < 0 || length <= 0) continue;
    if (offset + length > text.length) continue;
    const original = text.slice(offset, offset + length);
    // If backend original provided, prefer exact match; otherwise still accept by offset.
    if (s.original && s.original !== original) {
      // try to find near offset
      const idx = text.indexOf(s.original, Math.max(0, offset - 20));
      if (idx >= 0 && idx <= offset + 20) {
        out.push({ ...s, offset: idx, length: s.original.length, key: suggestionKey(s, i) });
        continue;
      }
      continue;
    }
    out.push({ ...s, offset, length, key: suggestionKey(s, i) });
  }
  out.sort((a, b) => a.offset - b.offset);
  return out;
}

function getMirrorStyle(field: EligibleField): CSSProperties {
  const cs = window.getComputedStyle(field);
  // Use fixed positioning relative to viewport; we will sync rect.
  return {
    position: 'fixed',
    overflow: 'hidden',
    whiteSpace: field instanceof HTMLTextAreaElement ? 'pre-wrap' : 'pre',
    wordWrap: 'break-word',
    overflowWrap: 'break-word',
    boxSizing: cs.boxSizing as CSSProperties['boxSizing'],
    font: cs.font,
    fontFamily: cs.fontFamily,
    fontSize: cs.fontSize,
    fontWeight: cs.fontWeight,
    fontStyle: cs.fontStyle,
    letterSpacing: cs.letterSpacing,
    lineHeight: cs.lineHeight,
    textTransform: cs.textTransform as CSSProperties['textTransform'],
    textIndent: cs.textIndent,
    textAlign: cs.textAlign as CSSProperties['textAlign'],
    padding: cs.padding,
    paddingTop: cs.paddingTop,
    paddingRight: cs.paddingRight,
    paddingBottom: cs.paddingBottom,
    paddingLeft: cs.paddingLeft,
    border: cs.border,
    borderWidth: cs.borderWidth,
    borderStyle: 'solid',
    borderColor: 'transparent',
    borderRadius: cs.borderRadius,
    margin: '0',
    background: 'transparent',
    color: 'transparent',
    pointerEvents: 'none',
    zIndex: 2147483000,
    scrollbarWidth: 'none' as unknown as CSSProperties['scrollbarWidth'],
  };
}

function rangesToNodes(text: string, suggestions: ActiveSuggestion[], onClick: (s: ActiveSuggestion, el: HTMLElement) => void) {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (const s of suggestions) {
    if (s.offset < cursor) continue;
    if (s.offset > cursor) {
      nodes.push(<span key={`t-${cursor}`}>{text.slice(cursor, s.offset)}</span>);
    }
    const chunk = text.slice(s.offset, s.offset + s.length);
    nodes.push(
      <span
        key={s.key}
        data-piteron-suggestion={s.key}
        role="button"
        tabIndex={0}
        aria-label={`Writing suggestion: ${s.suggestion}`}
        style={{
          color: 'transparent',
          textDecorationLine: 'underline',
          textDecorationStyle: 'wavy',
          textDecorationColor: 'var(--color-error, #dc2626)',
          textDecorationSkipInk: 'none',
          textUnderlineOffset: '2px',
          pointerEvents: 'auto',
          cursor: 'pointer',
          background: 'transparent',
        }}
        onMouseDown={(e) => {
          // Prevent field blur before click.
          e.preventDefault();
        }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onClick(s, e.currentTarget as HTMLElement);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            onClick(s, e.currentTarget as HTMLElement);
          }
        }}
      >
        {chunk}
      </span>,
    );
    cursor = s.offset + s.length;
  }
  if (cursor < text.length) nodes.push(<span key={`t-${cursor}`}>{text.slice(cursor)}</span>);
  return nodes;
}

export function InlineWritingProvider({ children }: { children?: React.ReactNode }) {
  const { user } = useWorkspaceContext();
  const userId = user?.id ?? null;
  const subscribe = useCallback((onStoreChange: () => void) => subscribeInlineWritingState(onStoreChange), []);
  const getSnapshot = useCallback(() => getInlineWritingState(userId), [userId]);
  const getServerSnapshot = useCallback((): InlineWritingState => 'unasked', []);
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const [promptField, setPromptField] = useState<EligibleField | null>(null);
  const [promptPos, setPromptPos] = useState<{ top: number; left: number } | null>(null);
  const [activeField, setActiveField] = useState<EligibleField | null>(null);
  const [suggestions, setSuggestions] = useState<ActiveSuggestion[]>([]);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [popover, setPopover] = useState<PopoverState | null>(null);
  const [overlayRect, setOverlayRect] = useState<DOMRect | null>(null);
  const [scroll, setScroll] = useState({ top: 0, left: 0 });

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastCheckedRef = useRef<{ field: EligibleField; text: string } | null>(null);
  const composingRef = useRef(false);
  const sessionSuppressedRef = useRef(false);
  const activeFieldRef = useRef<EligibleField | null>(null);
  const dismissedRef = useRef<Set<string>>(new Set());
  const suggestionsRef = useRef<ActiveSuggestion[]>([]);
  const stateRef = useRef<InlineWritingState>(state);
  const promptShownRef = useRef(false);

  useLayoutEffect(() => {
    activeFieldRef.current = activeField;
    dismissedRef.current = dismissed;
    suggestionsRef.current = suggestions;
    stateRef.current = state;
  }, [activeField, dismissed, suggestions, state]);

  const clearOverlay = useCallback(() => {
    setSuggestions([]);
    suggestionsRef.current = [];
    setPopover(null);
  }, []);

  const cancelPending = useCallback(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  const closePrompt = useCallback(() => {
    setPromptField(null);
    setPromptPos(null);
  }, []);

  const openPromptFor = useCallback((field: EligibleField) => {
    if (promptShownRef.current) return;
    promptShownRef.current = true;
    const rect = field.getBoundingClientRect();
    setPromptField(field);
    setPromptPos({ top: Math.min(window.innerHeight - 160, rect.bottom + 8), left: Math.min(window.innerWidth - 340, Math.max(8, rect.left)) });
  }, []);

  const enable = useCallback(() => {
    setInlineWritingState(userId, 'on');
    closePrompt();
  }, [closePrompt, userId]);

  const decline = useCallback(() => {
    setInlineWritingState(userId, 'off');
    closePrompt();
  }, [closePrompt, userId]);

  const syncRect = useCallback(() => {
    const field = activeFieldRef.current;
    if (!field || !field.isConnected) {
      setOverlayRect(null);
      return;
    }
    setOverlayRect(field.getBoundingClientRect());
    setScroll({ top: field.scrollTop, left: field.scrollLeft });
  }, []);

  const runCheck = useCallback(async (field: EligibleField) => {
    if (sessionSuppressedRef.current) return;
    if (stateRef.current !== 'on') return;
    if (document.activeElement !== field) return;
    if (!isEligibleField(field)) return;
    const raw = field.value ?? '';
    if (!shouldCheckText(raw)) {
      clearOverlay();
      return;
    }
    const text = raw.slice(0, MAX_TEXT_LENGTH);
    if (lastCheckedRef.current?.field === field && lastCheckedRef.current?.text === text) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      // analyzeText doesn't take signal; we gate by stale check.
      const response = await analyzeText(text, ['SPELLING', 'GRAMMAR']);
      if (controller.signal.aborted) return;
      if (document.activeElement !== field) return;
      if (stateRef.current !== 'on') return;
      const current = field.value.slice(0, MAX_TEXT_LENGTH);
      if (current !== text) return; // stale
      const normalized = normalizeSuggestions(response.suggestions ?? [], current)
        .filter((s) => s.type === 'SPELLING' || s.type === 'GRAMMAR' || s.category === 'SPELLING' || s.category === 'GRAMMAR');
      lastCheckedRef.current = { field, text: current };
      setSuggestions(normalized.filter((s) => !dismissedRef.current.has(s.key)));
      syncRect();
    } catch (err) {
      if (controller.signal.aborted) return;
      // Disable silently with no error toast if AI unavailable or access off.
      const status = err instanceof ApiRequestError ? err.status : undefined;
      const code = err instanceof ApiRequestError ? err.code : undefined;
      if (status === 503 || status === 403 || status === 401 || code === 'AI_NOT_CONFIGURED' || code === 'AI_ACCESS_DISABLED') {
        sessionSuppressedRef.current = true;
        clearOverlay();
        return;
      }
      // other failures: no retry, no toast
      clearOverlay();
    }
  }, [clearOverlay, syncRect]);

  const scheduleCheck = useCallback((field: EligibleField) => {
    if (sessionSuppressedRef.current) return;
    if (stateRef.current !== 'on') return;
    if (composingRef.current) return;
    if (!isEligibleField(field)) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void runCheck(field);
    }, DEBOUNCE_MS);
  }, [runCheck]);

  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target;
      if (!isEligibleField(target)) return;
      setActiveField(target);
      activeFieldRef.current = target;
      syncRect();
      if (stateRef.current === 'unasked') {
        openPromptFor(target);
        return;
      }
      if (stateRef.current === 'on') {
        scheduleCheck(target);
      }
    };

    const onFocusOut = (e: FocusEvent) => {
      const target = e.target;
      if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
      // Delay to allow popover click/mousedown.
      setTimeout(() => {
        if (activeFieldRef.current === target && document.activeElement !== target) {
          cancelPending();
          clearOverlay();
          setActiveField(null);
          activeFieldRef.current = null;
          lastCheckedRef.current = null;
          setDismissed(new Set());
          dismissedRef.current = new Set();
        }
      }, 150);
    };

    const onInput = (e: Event) => {
      const target = e.target;
      if (!isEligibleField(target)) return;
      if (activeFieldRef.current !== target) {
        setActiveField(target);
        activeFieldRef.current = target;
      }
      syncRect();
      if (stateRef.current === 'unasked') {
        openPromptFor(target);
        return;
      }
      if (stateRef.current !== 'on') return;
      // Any edit recomputes underlines - clear current stale suggestions now.
      setSuggestions([]);
      suggestionsRef.current = [];
      setPopover(null);
      setDismissed(new Set());
      dismissedRef.current = new Set();
      lastCheckedRef.current = null;
      scheduleCheck(target);
    };

    const onCompositionStart = () => { composingRef.current = true; cancelPending(); };
    const onCompositionEnd = (e: CompositionEvent) => {
      composingRef.current = false;
      const target = e.target;
      if (isEligibleField(target) && stateRef.current === 'on') scheduleCheck(target);
    };

    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    document.addEventListener('input', onInput, true);
    document.addEventListener('change', onInput, true);
    document.addEventListener('compositionstart', onCompositionStart, true);
    document.addEventListener('compositionend', onCompositionEnd, true);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('input', onInput, true);
      document.removeEventListener('change', onInput, true);
      document.removeEventListener('compositionstart', onCompositionStart, true);
      document.removeEventListener('compositionend', onCompositionEnd, true);
    };
  }, [cancelPending, clearOverlay, openPromptFor, scheduleCheck, syncRect]);

  const [prevState, setPrevState] = useState(state);
  if (prevState !== state) {
    setPrevState(state);
    if (state !== 'on') {
      if (suggestions.length > 0) setSuggestions([]);
      if (popover) setPopover(null);
    }
  }

  useEffect(() => {
    if (state === 'on' && activeFieldRef.current && isEligibleField(activeFieldRef.current) && document.activeElement === activeFieldRef.current) {
      scheduleCheck(activeFieldRef.current);
    }
    if (state !== 'on') {
      cancelPending();
    }
  }, [state, cancelPending, scheduleCheck]);

  useEffect(() => {
    const field = activeField;
    if (!field) return;
    const onScroll = () => syncRect();
    field.addEventListener('scroll', onScroll);
    window.addEventListener('resize', onScroll);
    window.addEventListener('scroll', onScroll, true);
    const id = window.setInterval(onScroll, 250);
    onScroll();
    return () => {
      field.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('scroll', onScroll, true);
      window.clearInterval(id);
    };
  }, [activeField, syncRect]);

  useEffect(() => {
    if (!popover) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPopover(null);
        activeFieldRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [popover]);

  const onUnderlineClick = useCallback((suggestion: ActiveSuggestion, el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    if (activeFieldRef.current) setPopover({ field: activeFieldRef.current, suggestion, rect });
  }, []);

  const applySuggestion = useCallback((popoverState: PopoverState) => {
    const { field, suggestion } = popoverState;
    const current = field.value;
    if (suggestion.offset < 0 || suggestion.offset + suggestion.length > current.length) {
      setPopover(null);
      return;
    }
    const actual = current.slice(suggestion.offset, suggestion.offset + suggestion.length);
    if (suggestion.original && actual !== suggestion.original) {
      setPopover(null);
      scheduleCheck(field);
      return;
    }
    const replacement = suggestion.suggestion ?? suggestion.replacement ?? '';
    const next = current.slice(0, suggestion.offset) + replacement + current.slice(suggestion.offset + suggestion.length);

    const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    desc?.set?.call(field, next);

    // Update selection near replacement end.
    const caret = suggestion.offset + replacement.length;
    try {
      field.setSelectionRange(caret, caret);
    } catch {}

    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));

    // Recompute offsets after edit.
    const delta = replacement.length - suggestion.length;
    setSuggestions((prev) => {
      const nextSuggestions = prev
        .filter((s) => s.key !== suggestion.key)
        .map((s) => {
          if (s.offset >= suggestion.offset + suggestion.length) {
            return { ...s, offset: s.offset + delta };
          }
          if (s.offset > suggestion.offset) return null;
          return s;
        })
        .filter((s): s is ActiveSuggestion => s !== null);
      suggestionsRef.current = nextSuggestions;
      return nextSuggestions;
    });
    setPopover(null);
    lastCheckedRef.current = null;
    scheduleCheck(field);
  }, [scheduleCheck]);

  const dismissSuggestion = useCallback((popoverState: PopoverState) => {
    const { suggestion } = popoverState;
    setDismissed((prev) => {
      const next = new Set(prev);
      next.add(suggestion.key);
      dismissedRef.current = next;
      return next;
    });
    setSuggestions((prev) => {
      const next = prev.filter((s) => s.key !== suggestion.key);
      suggestionsRef.current = next;
      return next;
    });
    setPopover(null);
  }, []);

  const visibleSuggestions = suggestions.filter((s) => !dismissed.has(s.key));

  return (
    <>
      {children}
      {typeof document !== 'undefined' && overlayRect && activeField && visibleSuggestions.length > 0
        ? createPortal(
            <div
              aria-hidden="true"
              style={{
                ...getMirrorStyle(activeField),
                top: overlayRect.top,
                left: overlayRect.left,
                width: overlayRect.width,
                height: overlayRect.height,
              }}
            >
              <div
                style={{
                  transform: `translate(${-scroll.left}px, ${-scroll.top}px)`,
                  minWidth: activeField instanceof HTMLTextAreaElement ? undefined : '100%',
                }}
              >
                {/* eslint-disable-next-line react-hooks/refs -- callback, not a ref access */}
                {rangesToNodes(activeField.value.slice(0, MAX_TEXT_LENGTH), visibleSuggestions, onUnderlineClick)}
                {activeField instanceof HTMLTextAreaElement && activeField.value.endsWith('\n') ? <span>{'\u200b'}</span> : null}
              </div>
            </div>,
            document.body,
          )
        : null}

      {typeof document !== 'undefined' && promptField && promptPos
        ? createPortal(
            <div
              role="dialog"
              aria-label="Inline writing check"
              className="fixed z-[2147483646] w-[320px] rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-lg"
              style={{ top: promptPos.top, left: promptPos.left }}
            >
              <p className="text-sm font-semibold text-[var(--color-text-primary)]">Check your writing as you type?</p>
              <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
                Text you type in the field is sent to PITERON AI to find mistakes.
              </p>
              <div className="mt-3 flex gap-2 justify-end">
                <Button variant="ghost" size="sm" onClick={decline}>Not now</Button>
                <Button variant="primary" size="sm" onClick={enable}>Turn on</Button>
              </div>
            </div>,
            document.body,
          )
        : null}

      {typeof document !== 'undefined' && popover
        ? createPortal(
            <div
              role="dialog"
              aria-label="Writing suggestion"
              className="fixed z-[2147483647] w-[280px] rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3 shadow-lg"
              style={{
                top: Math.min(window.innerHeight - 180, popover.rect.bottom + 6),
                left: Math.min(window.innerWidth - 300, Math.max(8, popover.rect.left)),
              }}
            >
              <p className="text-xs font-medium text-[var(--color-text-muted)] uppercase tracking-wide">
                {popover.suggestion.type === 'SPELLING' ? 'Spelling' : 'Grammar'}
              </p>
              <p className="mt-1 text-sm text-[var(--color-text-primary)]">
                <span className="line-through text-[var(--color-text-muted)]">{popover.suggestion.original}</span>
                {' → '}
                <span className="font-medium">{popover.suggestion.suggestion}</span>
              </p>
              {popover.suggestion.explanation ? (
                <p className="mt-1 text-xs text-[var(--color-text-secondary)]">{popover.suggestion.explanation}</p>
              ) : null}
              <div className="mt-3 flex gap-2 justify-end">
                <Button variant="ghost" size="sm" onClick={() => dismissSuggestion(popover)}>Dismiss</Button>
                <Button variant="primary" size="sm" onClick={() => applySuggestion(popover)}>Accept</Button>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
