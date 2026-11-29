"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { Spinner } from "@/components/ui/Spinner";
import { Textarea } from "@/components/ui/Textarea";
import { useWorkspaceContext } from "@/providers/WorkspaceProvider";
import { AiStatusBanner } from "@/components/ai/AiStatusBanner";
import { ApiRequestError } from "@/lib/api";
import {
  addAiActionProposals,
  type ProposedAiAction,
} from "@/lib/ai-action-proposals";
import {
  approveProposal,
  getProposal,
  queryAI,
  rejectProposal,
  type AiActionProposalRecord,
  type AiQueryResponse,
} from "@/services/ai";
import { AiMessage } from './ai-message';

// ─── Types ──────────────────────────────────────────────────────────────────

export type ProposalUiStatus =
  | 'PROPOSED'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXECUTING'
  | 'EXECUTED'
  | 'FAILED'
  | 'CANCELLED'
  | 'EXPIRED';

export interface MessageProposal {
  id: string;
  actionType: string;
  summary?: string | null;
  payload: Record<string, unknown>;
  status: ProposalUiStatus;
  expiresAt: string;
  /** Set when execution succeeds for CREATE_PROJECT. */
  resultProjectId?: string;
  /** Inline error shown on the card (server/permission/expired). */
  error?: string;
  /** True while approve/reject request is in flight. */
  pending?: boolean;
}

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  references?: AiQueryResponse["references"];
  serviceMessage?: string;
  error?: string;
  timestamp?: string;
  proposals?: MessageProposal[];
}

interface Conversation {
  id: string;
  /** Backend AI conversation id returned by /ai/chat. */
  conversationId?: string;
  title: string;
  messages: Message[];
  updatedAt: string;
}

// ─── localStorage persistence ───────────────────────────────────────────────
// Conversations are scoped to the active workspace so history never leaks
// between workspaces (key includes the workspace id).

const CONVERSATIONS_KEY_PREFIX = "nexus-ai-conversations";

function conversationsKey(workspaceId: string): string {
  return `${CONVERSATIONS_KEY_PREFIX}-${workspaceId}-v1`;
}

function isMessage(value: unknown): value is Message {
  if (typeof value !== "object" || value === null) return false;
  const m = value as Record<string, unknown>;
  return (
    typeof m.id === "string" &&
    (m.role === "user" || m.role === "assistant") &&
    typeof m.content === "string"
  );
}

function isConversation(value: unknown): value is Conversation {
  if (typeof value !== "object" || value === null) return false;
  const c = value as Record<string, unknown>;
  return (
    typeof c.id === "string" &&
    typeof c.title === "string" &&
    Array.isArray(c.messages) &&
    c.messages.every(isMessage) &&
    typeof c.updatedAt === "string" &&
    (c.conversationId === undefined || typeof c.conversationId === "string")
  );
}

function readConversations(workspaceId: string): Conversation[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(conversationsKey(workspaceId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isConversation)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

function writeConversations(workspaceId: string, items: Conversation[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      conversationsKey(workspaceId),
      JSON.stringify(items),
    );
  } catch {
    // Conversation history is a convenience; storage failures are non-fatal.
  }
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function newId(): string {
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function newConversationId(): string {
  return `conv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatTime(date: Date = new Date()): string {
  return date.toLocaleTimeString(undefined, {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
  });
}

function messageTimestamp(msg: Message): string {
  if (msg.timestamp) return msg.timestamp;
  // Backward-compat: recover the timestamp embedded in older message ids.
  const parts = msg.id.split("-");
  if (parts.length >= 2) {
    const recovered = new Date(Number(parts[1]));
    if (!Number.isNaN(recovered.getTime())) return formatTime(recovered);
  }
  return formatTime();
}

function conversationTitle(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "New conversation";
  return trimmed.length > 40 ? `${trimmed.slice(0, 37)}...` : trimmed;
}

/**
 * Map a backend AI error to a user-facing message. The backend error code is
 * read from the error object (never parsed from message text).
 */
function mapAiError(err: unknown): string {
  if (!(err instanceof ApiRequestError)) {
    return "Request failed. Please try again.";
  }
  switch (err.code) {
    case "AI_NOT_CONFIGURED":
      return "AI is not set up on this server yet.";
    case "AI_RATE_LIMITED":
      return "The AI provider is busy. Please try again in a moment.";
    case "AI_TIMEOUT":
      return "The AI took too long to respond. Please try again.";
    case "AI_UNAVAILABLE":
    case "AI_UPSTREAM_ERROR":
    case "AI_UPSTREAM_AUTH":
    case "AI_UPSTREAM_CREDITS":
      return "The AI service is temporarily unavailable.";
    default:
      return err.message;
  }
}

// ─── Page ───────────────────────────────────────────────────────────────────

export default function AIAssistantPage() {
  const { activeWorkspace } = useWorkspaceContext();
  const workspaceId = activeWorkspace?.id;

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<
    string | null
  >(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proposedCount, setProposedCount] = useState(0);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Messages are derived from the selected conversation so there is a single
  // source of truth that is also persisted to localStorage.
  const activeConversation = conversations.find(
    (c) => c.id === activeConversationId,
  );
  const messages: Message[] = activeConversation?.messages ?? [];

  // Load persisted conversations when the active workspace changes.
  // setState is deferred into a microtask callback to avoid cascading renders
  // from synchronous state updates inside an effect body.
  useEffect(() => {
    let active = true;
    const run = async (): Promise<void> => {
      if (!workspaceId) {
        if (active) {
          setConversations([]);
          setActiveConversationId(null);
        }
        return;
      }
      const saved = readConversations(workspaceId);
      if (active) {
        setConversations(saved);
        setActiveConversationId(saved.length > 0 ? saved[0].id : null);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [workspaceId]);

  // Persist conversations whenever they change and a workspace is active.
  useEffect(() => {
    if (!workspaceId) return;
    writeConversations(workspaceId, conversations);
  }, [workspaceId, conversations]);

  function selectConversation(id: string): void {
    setActiveConversationId(id);
    setError(null);
  }

  function startNewConversation(): void {
    setActiveConversationId(null);
    setInput("");
    setError(null);
  }

  function updateProposal(
    messageId: string,
    proposalId: string,
    patch: Partial<MessageProposal>,
  ): void {
    setConversations((prev) =>
      prev.map((c) => ({
        ...c,
        messages: c.messages.map((m) =>
          m.id !== messageId || !m.proposals
            ? m
            : {
                ...m,
                proposals: m.proposals.map((p) =>
                  p.id === proposalId ? { ...p, ...patch } : p,
                ),
              },
        ),
      })),
    );
  }

  function proposalProjectId(record: AiActionProposalRecord): string | null {
    const result = record.executionResult;
    if (!result || typeof result !== 'object' || Array.isArray(result)) return null;
    const projectId = (result as Record<string, unknown>).projectId;
    return typeof projectId === 'string' && projectId ? projectId : null;
  }

  async function handleApproveProposal(messageId: string, proposal: MessageProposal): Promise<void> {
    if (proposal.pending) return;
    updateProposal(messageId, proposal.id, { pending: true, error: undefined });
    try {
      const executed = await approveProposal(proposal.id);
      const projectId = proposalProjectId(executed);
      updateProposal(messageId, proposal.id, {
        pending: false,
        status: executed.status,
        error: undefined,
        ...(projectId ? { resultProjectId: projectId } : {}),
      });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'AI_ACTION_NOT_APPROVED') {
        try {
          const latest = await getProposal(proposal.id);
          const projectId = proposalProjectId(latest);
          if (latest.status === 'EXECUTED') {
            updateProposal(messageId, proposal.id, {
              pending: false,
              status: 'EXECUTED',
              error: undefined,
              ...(projectId ? { resultProjectId: projectId } : {}),
            });
            return;
          }
          if (latest.status === 'REJECTED' || latest.status === 'CANCELLED') {
            updateProposal(messageId, proposal.id, {
              pending: false,
              status: latest.status,
              error: undefined,
            });
            return;
          }
        } catch {
          // Fall through to show the original error below.
        }
      }

      const message =
        err instanceof ApiRequestError
          ? err.code === 'AI_ACTION_EXPIRED'
            ? 'This proposal has expired. Ask the assistant to propose it again.'
            : err.code === 'AI_ACTION_ALREADY_EXECUTING'
              ? 'This proposal is already being processed. Please wait a moment.'
              : err.message
          : 'Request failed. Please try again.';
      updateProposal(messageId, proposal.id, { pending: false, error: message });
    }
  }

  async function handleRejectProposal(messageId: string, proposal: MessageProposal): Promise<void> {
    if (proposal.pending) return;
    updateProposal(messageId, proposal.id, { pending: true, error: undefined });
    try {
      const rejected = await rejectProposal(proposal.id);
      updateProposal(messageId, proposal.id, {
        pending: false,
        status: rejected.status,
        error: undefined,
      });
    } catch (err) {
      const message =
        err instanceof ApiRequestError ? err.message : 'Request failed. Please try again.';
      updateProposal(messageId, proposal.id, { pending: false, error: message });
    }
  }

  async function handleSend(text?: string) {
    const query = (text ?? input).trim();
    if (!query || loading) return;

    let targetConversationId = activeConversationId;
    const isNewConversation = !targetConversationId;

    const userMsg: Message = {
      id: newId(),
      role: "user",
      content: query,
      timestamp: formatTime(),
    };

    if (isNewConversation) {
      const newConversation: Conversation = {
        id: newConversationId(),
        title: conversationTitle(query),
        messages: [userMsg],
        updatedAt: new Date().toISOString(),
      };
      setConversations((prev) => [newConversation, ...prev]);
      setActiveConversationId(newConversation.id);
      targetConversationId = newConversation.id;
    } else {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === targetConversationId
            ? {
                ...c,
                messages: [...c.messages, userMsg],
                updatedAt: new Date().toISOString(),
              }
            : c,
        ),
      );
    }

    setInput("");
    const inputEl = document.getElementById(
      "ai-input",
    ) as HTMLTextAreaElement | null;
    if (inputEl) inputEl.style.height = "auto";
    setLoading(true);
    setError(null);

    const activeBackendConversationId = isNewConversation
      ? undefined
      : conversations.find((c) => c.id === targetConversationId)?.conversationId;

    const sendQuery = async (conversationId?: string) =>
      queryAI(query, workspaceId, conversationId);

    try {
      let response: AiQueryResponse;
      try {
        response = await sendQuery(activeBackendConversationId);
      } catch (err) {
        const invalidConversation =
          err instanceof ApiRequestError &&
          (err.code === "AI_CONVERSATION_NOT_FOUND" ||
            err.code === "AI_CONVERSATION_ARCHIVED" ||
            err.code === "AI_CONVERSATION_SCOPE_MISMATCH");
        if (!invalidConversation || !activeBackendConversationId) throw err;

        setError("That conversation is no longer available. Started a new conversation.");
        setConversations((prev) =>
          prev.map((c) =>
            c.id === targetConversationId ? { ...c, conversationId: undefined } : c,
          ),
        );
        response = await sendQuery(undefined);
      }

      const proposals: MessageProposal[] = (response.proposals ?? []).map((p) => ({
        id: p.id,
        actionType: p.actionType,
        summary: p.summary ?? null,
        payload: p.payload ?? {},
        status: p.status,
        expiresAt: p.expiresAt,
      }));
      const assistantMsg: Message = {
        id: newId(),
        role: "assistant",
        content: response.answer ?? response.message,
        references: response.references,
        serviceMessage: response.answer === null ? response.message : undefined,
        timestamp: formatTime(),
        ...(proposals.length > 0 ? { proposals } : {}),
      };
      setConversations((prev) =>
        prev.map((c) =>
          c.id === targetConversationId
            ? {
                ...c,
                conversationId: response.conversationId ?? c.conversationId,
                messages: [...c.messages, assistantMsg],
                updatedAt: new Date().toISOString(),
              }
            : c,
        ),
      );

      // Queue any actions the backend proposed. The approval surface lives at
      // /app/ai-actions and never executes anything without explicit approval.
      if (workspaceId && response.proposedActions?.length) {
        const legacyProposals: ProposedAiAction[] = response.proposedActions.map(
          (action) => ({
            id: action.id,
            workspaceId,
            actionType: action.actionType,
            description: action.description,
            payload: action.payload,
            proposedAt: action.proposedAt,
            status: "PENDING",
          }),
        );
        addAiActionProposals(legacyProposals);
        setProposedCount((count) => count + legacyProposals.length);
      }
    } catch (err) {
      const errText = mapAiError(err);
      setError(errText);
      const errorMsg: Message = {
        id: newId(),
        role: "assistant",
        content: "",
        error: errText,
        timestamp: formatTime(),
      };
      setConversations((prev) =>
        prev.map((c) =>
          c.id === targetConversationId
            ? {
                ...c,
                messages: [...c.messages, errorMsg],
                updatedAt: new Date().toISOString(),
              }
            : c,
        ),
      );
    } finally {
      setLoading(false);
      setTimeout(() => {
        // Guard for environments (and test DOMs) where scrollIntoView is not
        // implemented; scrolling is a progressive enhancement only.
        if (typeof bottomRef.current?.scrollIntoView === "function") {
          bottomRef.current.scrollIntoView({ behavior: "smooth" });
        }
      }, 50);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  }

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-6xl flex-col">
      <div className="shrink-0">
        <PageHeader
          title="AI Assistant"
          description="Ask questions about your workspace, tasks, and documents."
        />

        <AiStatusBanner className="mb-4" />

        {proposedCount > 0 && (
          <Alert variant="info" className="mb-4">
            {proposedCount} AI-proposed action{proposedCount !== 1 ? "s" : ""}{" "}
            awaiting your review.{" "}
            <Link className="font-medium underline" href="/app/ai-actions">
              Review AI actions
            </Link>
          </Alert>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
        {/* Conversation list sidebar */}
        <aside className="flex max-h-40 min-h-0 w-full flex-shrink-0 flex-col gap-2 lg:max-h-none lg:w-72">
          <div className="flex flex-col gap-2 px-4 py-2 sm:px-0 lg:px-4">
            <Button
              onClick={startNewConversation}
              disabled={loading}
              size="sm"
              variant="secondary"
              className="w-full justify-between gap-2"
            >
              New conversation
            </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-1 lg:p-4">
            {conversations.length === 0 ? (
              <EmptyState
                title="No conversations yet"
                description="Your recent AI conversations will appear here."
                className="py-4"
              />
            ) : (
              <>
                {conversations.map((conv) => {
                  const isActive = activeConversationId === conv.id;
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => selectConversation(conv.id)}
                      aria-pressed={isActive}
                      className={[
                        "w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-[var(--radius-md)] text-sm text-left transition-colors",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-0 border border-transparent",
                        isActive
                          ? "bg-[var(--color-primary)] text-white border-[var(--color-primary)]"
                          : "bg-[var(--color-surface-secondary)] text-[var(--color-text-primary)] hover:bg-[var(--color-surface-secondary)] border-[var(--color-border)]",
                      ].join(" ")}
                    >
                      <div className="min-w-0 flex flex-col gap-0.5">
                        <div className="flex items-center gap-2">
                          <p className="truncate font-medium">{conv.title}</p>
                          <Badge variant="default">
                            {conv.messages.length}
                          </Badge>
                        </div>
                        <p className="text-xs text-[var(--color-text-muted)] truncate">
                          {formatTime(new Date(conv.updatedAt))}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </>
            )}
          </div>
        </aside>

        {/* Conversation */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div
            className="min-h-0 flex-1 overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
            aria-label="AI conversation"
            aria-live="polite"
          >
            {messages.length === 0 ? (
              <div className="flex flex-col items-center gap-4 py-8">
                <EmptyState
                  title="Start a conversation"
                  description={
                    activeConversationId
                      ? "Ask a question about your workspace, projects, or tasks. Press Enter or click Send."
                      : "Open a conversation from the list, or start a new one."
                  }
                />
                <div className="flex flex-wrap justify-center gap-2">
                  {['How do I create a project?', 'Create a project for me'].map((prompt) => (
                    <Button
                      key={prompt}
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        void handleSend(prompt);
                      }}
                      disabled={loading}
                    >
                      {prompt}
                    </Button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {messages.map((msg) => (
                  <div key={msg.id} className="flex flex-col gap-1">
                    <div className="w-full">
                      <div
                        className={
                          msg.role === "user" ? "text-right" : "text-left"
                        }
                      >
                        <span className="text-xs text-[var(--color-text-muted)]">
                          {messageTimestamp(msg)}
                        </span>
                      </div>
                      <div
                        className={[
                          "flex",
                          msg.role === "user" ? "justify-end" : "justify-start",
                        ].join(" ")}
                      >
                        <div
                          className={[
                            "max-w-[80%] rounded-[var(--radius-lg)] px-4 py-3 text-sm",
                            msg.role === "user"
                              ? "bg-[var(--color-primary)] text-white"
                              : "bg-[var(--color-surface-secondary)] text-[var(--color-text-primary)]",
                          ].join(" ")}
                        >
                          {msg.error ? (
                            <p className="text-[var(--color-error)]">
                              {msg.error}
                            </p>
                          ) : (
                            <>
                              {msg.content && (
                                <p className="whitespace-pre-wrap">
                                  <AiMessage content={msg.content} references={msg.references} />
                                </p>
                              )}
                              {msg.serviceMessage && !msg.content && (
                                <p className="italic text-[var(--color-text-muted)]">
                                  {msg.serviceMessage}
                                </p>
                              )}
                              {msg.references && msg.references.length > 0 && (
                                <div className="mt-2 border-t border-[var(--color-border)] pt-2">
                                  <p className="text-xs font-medium text-[var(--color-text-secondary)]">
                                    References:
                                  </p>
                                  <ul className="mt-1 space-y-0.5">
                                    {msg.references.map((ref) => (
                                      <li
                                        key={ref.id}
                                        className="text-xs text-[var(--color-text-muted)]"
                                      >
                                        [{ref.type}] {ref.title}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                              {msg.proposals?.some((p) => p.actionType === 'CREATE_PROJECT') && (
                                <div className="mt-3 space-y-3">
                                  {msg.proposals
                                    .filter((p) => p.actionType === 'CREATE_PROJECT')
                                    .map((proposal) => (
                                      <CreateProjectProposalCard
                                        key={proposal.id}
                                        proposal={proposal}
                                        onApprove={() => {
                                          void handleApproveProposal(msg.id, proposal);
                                        }}
                                        onReject={() => {
                                          void handleRejectProposal(msg.id, proposal);
                                        }}
                                      />
                                    ))}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
                {loading && (
                  <div className="flex justify-start">
                    <div className="flex items-center gap-2 rounded-[var(--radius-lg)] bg-[var(--color-surface-secondary)] px-4 py-3">
                      <Spinner className="h-4 w-4" />
                      <span className="text-sm text-[var(--color-text-muted)]">
                        Thinking…
                      </span>
                    </div>
                  </div>
                )}
                <div ref={bottomRef} />
              </div>
            )}
          </div>

          {/* Input */}
          <Card className="mt-3 shrink-0 p-3">
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <Textarea
                  id="ai-input"
                  label="Your question"
                  srOnlyLabel
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask about your projects, tasks, or workspace… (Enter to send, Shift+Enter for new line)"
                  rows={2}
                  resize="none"
                  className="max-h-48"
                  onInput={(e) => {
                    const el = e.currentTarget;
                    el.style.height = "auto";
                    el.style.height = `${Math.min(el.scrollHeight, 192)}px`;
                  }}
                  disabled={loading}
                />
              </div>
              <Button
                onClick={() => {
                  void handleSend();
                }}
                loading={loading}
                disabled={loading || !input.trim()}
                className="self-end"
                aria-label="Send message"
              >
                Send
              </Button>
            </div>
            {error && (
              <Alert variant="error" className="mt-2">
                {error}
              </Alert>
            )}
            <p className="mt-1.5 text-xs text-[var(--color-text-muted)]">
              Results are scoped to your workspace. The AI service may not have
              access to all resources.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}

function formatProposalExpiry(expiresAt: string): string {
  const date = new Date(expiresAt);
  if (Number.isNaN(date.getTime())) return 'Expiry unknown';
  return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
}

function CreateProjectProposalCard({
  proposal,
  onApprove,
  onReject,
}: {
  proposal: MessageProposal;
  onApprove: () => void;
  onReject: () => void;
}) {
  const payload = proposal.payload ?? {};
  const name = typeof payload.name === 'string' ? payload.name : 'Untitled project';
  const key = typeof payload.key === 'string' ? payload.key : '';
  const description = typeof payload.description === 'string' ? payload.description : '';
  const isTerminal =
    proposal.status === 'EXECUTED' ||
    proposal.status === 'REJECTED' ||
    proposal.status === 'CANCELLED';
  const isPending = proposal.pending === true;
  const showActions = !isTerminal && proposal.status !== 'FAILED' && proposal.status !== 'EXPIRED';

  return (
    <Card className="border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-muted)]">
            Project proposal
          </p>
          <p className="mt-1 text-sm font-semibold text-[var(--color-text-primary)]">{name}</p>
          {key ? (
            <p className="text-xs text-[var(--color-text-muted)]">
              Key: <span className="font-mono">{key}</span>
            </p>
          ) : null}
        </div>
        <Badge variant={proposal.status === 'EXECUTED' ? 'success' : proposal.status === 'REJECTED' || proposal.status === 'CANCELLED' ? 'default' : 'warning'}>
          {proposal.status}
        </Badge>
      </div>

      {description ? (
        <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--color-text-secondary)]">{description}</p>
      ) : null}

      {!isTerminal && proposal.status !== 'EXPIRED' ? (
        <p className="mt-2 text-xs text-[var(--color-text-muted)]">
          Expires at {formatProposalExpiry(proposal.expiresAt)}. Approval requires your explicit confirmation.
        </p>
      ) : null}

      {proposal.status === 'EXECUTED' ? (
        <Alert variant="success" className="mt-3">
          Project created
          {proposal.resultProjectId ? (
            <>
              {' '}
              <Link className="font-medium underline" href={`/app/projects/${proposal.resultProjectId}`}>
                View project
              </Link>
            </>
          ) : null}
          .
        </Alert>
      ) : null}

      {proposal.status === 'REJECTED' || proposal.status === 'CANCELLED' ? (
        <p className="mt-3 text-sm text-[var(--color-text-muted)]">Cancelled</p>
      ) : null}

      {proposal.status === 'EXPIRED' ? (
        <Alert variant="warning" className="mt-3">
          This proposal has expired. Ask the assistant to propose it again.
        </Alert>
      ) : null}

      {proposal.error ? (
        <Alert variant="error" className="mt-3">
          {proposal.error}
        </Alert>
      ) : null}

      {showActions ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={onApprove} disabled={isPending} loading={isPending}>
            Approve
          </Button>
          <Button size="sm" variant="secondary" onClick={onReject} disabled={isPending}>
            Reject
          </Button>
        </div>
      ) : null}
    </Card>
  );
}
