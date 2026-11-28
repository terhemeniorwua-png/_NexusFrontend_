'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { ChecksIcon, ChevronDownIcon, PlusIcon, SearchIcon } from './icons';
import type { WorkspaceSummary } from '@/types/navigation';

const kindLabels: Record<WorkspaceSummary['kind'], string> = {
  individual: 'Individual',
  company: 'Company',
  institution: 'Institution',
};

const AVATAR_COLORS = [
  'bg-rose-500',
  'bg-orange-500',
  'bg-amber-500',
  'bg-emerald-500',
  'bg-teal-500',
  'bg-sky-500',
  'bg-blue-500',
  'bg-indigo-500',
  'bg-violet-500',
  'bg-fuchsia-500',
];

function hashId(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function avatarColor(id: string): string {
  return AVATAR_COLORS[hashId(id) % AVATAR_COLORS.length];
}

function workspaceInitial(name: string): string {
  return name.trim().charAt(0).toUpperCase() || 'W';
}

function workspaceTypeLabel(workspace: WorkspaceSummary): string {
  return workspace.kindLabel ?? kindLabels[workspace.kind];
}

interface WorkspaceSwitcherProps {
  workspaces: WorkspaceSummary[];
  activeWorkspaceId: string;
  onWorkspaceChange: (workspaceId: string) => void;
  collapsed?: boolean;
  className?: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  createHref?: string;
  manageHref?: string;
}

type PanelItem =
  | { type: 'workspace'; workspace: WorkspaceSummary }
  | { type: 'create' }
  | { type: 'manage' };

export function WorkspaceSwitcher({
  workspaces,
  activeWorkspaceId,
  onWorkspaceChange,
  collapsed = false,
  className = '',
  loading = false,
  error = null,
  onRetry,
  createHref = '/app/workspaces',
  manageHref = '/app/workspaces',
}: WorkspaceSwitcherProps) {
  const router = useRouter();
  const uid = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Array<HTMLElement | null>>([]);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [panelStyle, setPanelStyle] = useState<React.CSSProperties>({});
  const [activeIndex, setActiveIndex] = useState(0);
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);

  const active =
    workspaces.find((workspace) => workspace.id === activeWorkspaceId) ?? workspaces[0] ?? null;

  const showSearch = workspaces.length > 6;
  const normalizedQuery = query.trim().toLowerCase();
  const filteredWorkspaces = useMemo(() => {
    if (!normalizedQuery) return workspaces;
    return workspaces.filter((workspace) => {
      const label = workspaceTypeLabel(workspace).toLowerCase();
      return workspace.name.toLowerCase().includes(normalizedQuery) || label.includes(normalizedQuery);
    });
  }, [normalizedQuery, workspaces]);

  const panelItems = useMemo<PanelItem[]>(() => {
    const items: PanelItem[] = filteredWorkspaces.map((workspace) => ({ type: 'workspace', workspace }));
    items.push({ type: 'create' });
    if (manageHref) items.push({ type: 'manage' });
    return items;
  }, [filteredWorkspaces, manageHref]);

  const focusableIndexes = useMemo(
    () => panelItems.map((_, index) => index),
    [panelItems],
  );

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const width = 280;
    const margin = 8;
    const left = Math.min(Math.max(margin, rect.left), window.innerWidth - width - margin);
    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUp = spaceBelow < 320 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(160, Math.min(420, openUp ? spaceAbove : spaceBelow));
    setPanelStyle({
      position: 'fixed',
      left,
      width,
      maxHeight,
      ...(openUp ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }),
    });
  }, []);

  const close = useCallback((returnFocus = true) => {
    setOpen(false);
    setQuery('');
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  const openPanel = useCallback(() => {
    setOpen(true);
    setQuery('');
    const currentIndex = workspaces.findIndex((workspace) => workspace.id === active?.id);
    setActiveIndex(currentIndex >= 0 ? currentIndex : 0);
  }, [active?.id, workspaces]);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const handle = () => updatePosition();
    window.addEventListener('resize', handle);
    window.addEventListener('scroll', handle, true);
    return () => {
      window.removeEventListener('resize', handle);
      window.removeEventListener('scroll', handle, true);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [close, open]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      if (showSearch) {
        searchRef.current?.focus();
        return;
      }
      itemRefs.current[activeIndex]?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, showSearch, activeIndex]);

  const moveFocus = useCallback((direction: 1 | -1, from?: number) => {
    if (focusableIndexes.length === 0) return;
    const current = from ?? focusableIndexes.findIndex((index) => itemRefs.current[index] === document.activeElement);
    const nextPos = current === -1
      ? (direction === 1 ? 0 : focusableIndexes.length - 1)
      : (current + direction + focusableIndexes.length) % focusableIndexes.length;
    const nextIndex = focusableIndexes[nextPos];
    setActiveIndex(nextIndex);
    itemRefs.current[nextIndex]?.focus();
  }, [focusableIndexes]);

  const moveToEdge = useCallback((edge: 'start' | 'end') => {
    if (focusableIndexes.length === 0) return;
    const nextIndex = edge === 'start' ? focusableIndexes[0] : focusableIndexes[focusableIndexes.length - 1];
    setActiveIndex(nextIndex);
    itemRefs.current[nextIndex]?.focus();
  }, [focusableIndexes]);

  const selectItem = useCallback((item: PanelItem) => {
    if (item.type === 'workspace') {
      onWorkspaceChange(item.workspace.id);
      close();
      return;
    }
    if (item.type === 'create') {
      close(false);
      router.push(createHref);
      return;
    }
    close(false);
    router.push(manageHref);
  }, [close, createHref, manageHref, onWorkspaceChange, router]);

  const onPanelKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';

    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveFocus(1);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveFocus(-1);
      return;
    }
    if (event.key === 'Home' && !isInput) {
      event.preventDefault();
      moveToEdge('start');
      return;
    }
    if (event.key === 'End' && !isInput) {
      event.preventDefault();
      moveToEdge('end');
      return;
    }
    if (event.key === 'Enter' && isInput) {
      event.preventDefault();
      const item = panelItems[activeIndex];
      if (item) selectItem(item);
      return;
    }
    if (event.key === 'Tab') {
      close(false);
    }
  };

  const panelId = `${uid}-workspace-panel`;
  const triggerLabel = active
    ? `Switch workspace: ${active.name}, ${workspaceTypeLabel(active)}`
    : 'Switch workspace';

  const trigger = (
    <button
      ref={triggerRef}
      type="button"
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      aria-label={triggerLabel}
      onClick={() => (open ? close() : openPanel())}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown' && !open) {
          event.preventDefault();
          openPanel();
        }
        if (event.key === 'Escape' && open) {
          event.preventDefault();
          close();
        }
      }}
      className={[
        'group inline-flex w-full items-center gap-2 rounded-[var(--radius-md)] px-2 py-1.5',
        'text-left transition-colors duration-150',
        'hover:bg-[var(--color-surface-secondary)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-surface)]',
        className,
      ].filter(Boolean).join(' ')}
    >
      <span
        aria-hidden="true"
        className={[
          'flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[8px] text-sm font-semibold text-white shadow-sm',
          active ? avatarColor(active.id) : 'bg-[var(--color-primary)]',
        ].join(' ')}
      >
        {active ? workspaceInitial(active.name) : 'W'}
      </span>

      {collapsed ? (
        <span className="sr-only">{active?.name ?? 'No workspace'}</span>
      ) : (
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-[var(--color-text-primary)]">
            {active?.name ?? 'No workspace'}
          </span>
          <span className="block truncate text-xs text-[var(--color-text-secondary)]">
            {active ? workspaceTypeLabel(active) : 'Select a workspace'}
          </span>
        </span>
      )}

      <ChevronDownIcon
        className={[
          'flex-shrink-0 text-[var(--color-text-secondary)] transition-transform duration-150',
          open ? 'rotate-180' : '',
          collapsed ? 'ml-0' : 'ml-auto',
        ].filter(Boolean).join(' ')}
      />
    </button>
  );

  const panel = open && mounted ? createPortal(
    <div
      ref={panelRef}
      id={panelId}
      role="dialog"
      aria-label="Workspaces"
      onKeyDown={onPanelKeyDown}
      style={panelStyle}
      className={[
        'z-[var(--z-popover,1000)] flex flex-col overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] shadow-lg',
        'animate-[nx-pop-in_150ms_var(--ease-standard)] motion-reduce:animate-none',
      ].join(' ')}
    >
      <div className="border-b border-[var(--color-border)] px-3 py-2.5">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">Workspaces</p>
        {showSearch && (
          <label className="mt-2 flex items-center gap-2 rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-2.5 focus-within:ring-2 focus-within:ring-[var(--color-primary)]">
            <SearchIcon size={14} className="flex-shrink-0 text-[var(--color-text-secondary)]" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              placeholder="Search workspaces"
              aria-label="Search workspaces"
              className="h-9 w-full bg-transparent text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)] focus:outline-none"
            />
          </label>
        )}
      </div>

      <div className="min-h-0 overflow-y-auto p-1.5" role="listbox" aria-label="Workspace list">
        {loading ? (
          <div className="space-y-1 px-1 py-1" aria-label="Loading workspaces">
            {[0, 1, 2].map((index) => (
              <div key={index} className="flex min-h-[44px] items-center gap-3 rounded-lg px-2 py-2">
                <div className="h-8 w-8 animate-pulse rounded-[8px] bg-[var(--color-surface-secondary)]" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3 w-2/3 animate-pulse rounded bg-[var(--color-surface-secondary)]" />
                  <div className="h-2.5 w-1/3 animate-pulse rounded bg-[var(--color-surface-secondary)]" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="px-2 py-3">
            <p className="text-sm text-[var(--color-error)]" role="status">{error}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="mt-2 rounded-md px-2 py-1 text-sm font-medium text-[var(--color-primary)] hover:bg-[var(--color-surface-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
              >
                Retry
              </button>
            )}
          </div>
        ) : filteredWorkspaces.length === 0 ? (
          <p className="px-2 py-3 text-sm text-[var(--color-text-secondary)]" role="status">No workspaces found.</p>
        ) : (
          filteredWorkspaces.map((workspace, index) => {
            const isActive = active?.id === workspace.id;
            return (
              <button
                key={workspace.id}
                ref={(node) => { itemRefs.current[index] = node; }}
                type="button"
                role="option"
                aria-selected={isActive}
                aria-current={isActive ? 'true' : undefined}
                tabIndex={-1}
                onClick={() => selectItem({ type: 'workspace', workspace })}
                className={[
                  'flex min-h-[44px] w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors duration-150',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-primary)]',
                  isActive
                    ? 'bg-[var(--color-primary-soft)] text-[var(--color-text-primary)]'
                    : 'text-[var(--color-text-primary)] hover:bg-[var(--color-surface-secondary)]',
                ].join(' ')}
              >
                <span aria-hidden="true" className={['flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[8px] text-sm font-semibold text-white', avatarColor(workspace.id)].join(' ')}>
                  {workspaceInitial(workspace.name)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{workspace.name}</span>
                  <span className="block truncate text-xs text-[var(--color-text-secondary)]">{workspaceTypeLabel(workspace)}</span>
                </span>
                {isActive && <ChecksIcon className="flex-shrink-0 text-[var(--color-primary)]" />}
              </button>
            );
          })
        )}
      </div>

      <div className="border-t border-[var(--color-border)] p-1.5">
        <button
          ref={(node) => { itemRefs.current[filteredWorkspaces.length] = node; }}
          type="button"
          role="option"
          aria-selected={false}
          tabIndex={-1}
          onClick={() => selectItem({ type: 'create' })}
          className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm font-medium text-[var(--color-text-primary)] transition-colors duration-150 hover:bg-[var(--color-surface-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-primary)]"
        >
          <span aria-hidden="true" className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[8px] border border-dashed border-[var(--color-border)] text-[var(--color-text-secondary)]">
            <PlusIcon size={16} />
          </span>
          <span>Create new workspace</span>
        </button>
        {manageHref && (
          <button
            ref={(node) => { itemRefs.current[filteredWorkspaces.length + 1] = node; }}
            type="button"
            role="option"
            aria-selected={false}
            tabIndex={-1}
            onClick={() => selectItem({ type: 'manage' })}
            className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm text-[var(--color-text-secondary)] transition-colors duration-150 hover:bg-[var(--color-surface-secondary)] hover:text-[var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-primary)]"
          >
            <span className="pl-11">Manage workspaces</span>
          </button>
        )}
      </div>
    </div>,
    document.body,
  ) : null;

  return (
    <>
      {trigger}
      {panel}
    </>
  );
}
