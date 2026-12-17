"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  History,
  KeyRound,
  PanelBottom,
  PanelRight,
  Plus,
  Search,
  Terminal,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import {
  ChainOfThought,
  ChainOfThoughtContent,
  ChainOfThoughtHeader,
  ChainOfThoughtStep,
} from "@/components/ai-elements/chain-of-thought";
import {
  Confirmation,
  ConfirmationAccepted,
  ConfirmationAction,
  ConfirmationActions,
  ConfirmationRejected,
  ConfirmationRequest,
  ConfirmationTitle,
} from "@/components/ai-elements/confirmation";
import {
  Context,
  ContextContent,
  ContextContentBody,
  ContextContentHeader,
  ContextTrigger,
} from "@/components/ai-elements/context";
import { Progress } from "@/components/ui/progress";
import {
  PromptInput,
  PromptInputBody,
  PromptInputButton,
  PromptInputFooter,
  PromptInputSelect,
  PromptInputSelectContent,
  PromptInputSelectItem,
  PromptInputSelectTrigger,
  PromptInputSelectValue,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
} from "@/components/ui/sidebar";

function AiEmblem({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 2.5L14.3 8.2L20 10.5L14.3 12.8L12 18.5L9.7 12.8L4 10.5L9.7 8.2L12 2.5Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <circle cx="18.5" cy="18.5" r="2" fill="currentColor" />
    </svg>
  );
}

interface AgentActionLog {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
  summary: string;
}

interface PendingApprovalItem {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  title: string;
  description: string;
  approval: { id: string } | { id: string; approved: boolean; reason?: string };
  state: "approval-requested" | "output-available" | "output-denied";
  resultSummary?: string;
}

interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  totalTokens: number;
}

interface UiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  reasoning?: string;
  actions?: AgentActionLog[];
  approvals?: PendingApprovalItem[];
  error?: boolean;
}

interface ChatSession {
  id: string;
  title: string;
  updatedAt: string;
  messages: UiMessage[];
  usage?: TokenUsage;
}

interface GroqModelOption {
  id: string;
  label: string;
  description: string;
}

interface AdminAiDockProps {
  pollId?: string;
  pollTitle?: string;
  onMutated: () => Promise<void> | void;
}

const SESSION_KEY_STORAGE = "ff_groq_api_key";
const CHATS_STORAGE_KEY = "forma_kairo_chats_v1";
const MAX_SAVED_CHATS = 30;
const MODEL_CONTEXT_WINDOW = 131072;

function makeSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `chat-${Math.random().toString(36).slice(2, 10)}`;
}

function summarizeTitle(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= 40) return clean;
  return `${clean.slice(0, 38)}…`;
}

function formatShortTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function AdminAiDock({ pollId, pollTitle, onMutated }: AdminAiDockProps) {
  const [mode, setMode] = useState<"bottom" | "sidebar">("bottom");
  const [bottomOpen, setBottomOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const [hasServerKey, setHasServerKey] = useState<boolean | null>(null);
  const [customApiKey, setCustomApiKey] = useState(() => {
    if (typeof window === "undefined") return "";
    return window.sessionStorage.getItem(SESSION_KEY_STORAGE) ?? "";
  });
  const [models, setModels] = useState<GroqModelOption[]>([]);
  const [selectedModel, setSelectedModel] = useState(() => {
    if (typeof window === "undefined") return "openai/gpt-oss-120b";
    return window.localStorage.getItem("forma_kairo_model") ?? "openai/gpt-oss-120b";
  });

  const [sessions, setSessions] = useState<ChatSession[]>(() => {
    if (typeof window === "undefined") {
      return [{ id: "initial", title: "New chat", updatedAt: "", messages: [] }];
    }
    try {
      const raw = window.localStorage.getItem(CHATS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ChatSession[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // ignore invalid storage
    }
    return [
      {
        id: makeSessionId(),
        title: "New chat",
        updatedAt: new Date().toISOString(),
        messages: [],
      },
    ];
  });

  const [activeSessionId, setActiveSessionId] = useState<string>(
    () => sessions[0]?.id ?? "initial"
  );
  const [loading, setLoading] = useState(false);
  const [executingApprovalId, setExecutingApprovalId] = useState<string | null>(null);
  const [modelSelectOpen, setModelSelectOpen] = useState(false);
  const [isWrapping, setIsWrapping] = useState(false);

  const dockRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const msgCounterRef = useRef(0);
  const nextId = (prefix: string) => {
    msgCounterRef.current += 1;
    return `${prefix}-${msgCounterRef.current}`;
  };

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0],
    [sessions, activeSessionId]
  );

  const messages = useMemo(() => activeSession?.messages ?? [], [activeSession]);
  const sessionUsage = activeSession?.usage ?? {
    inputTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
    totalTokens: 0,
  };

  useEffect(() => {
    try {
      const nonEmptyOrActive = sessions
        .filter((s) => s.messages.length > 0 || s.id === activeSessionId)
        .slice(0, MAX_SAVED_CHATS);
      window.localStorage.setItem(CHATS_STORAGE_KEY, JSON.stringify(nonEmptyOrActive));
    } catch {
      // ignore quota errors
    }
  }, [sessions, activeSessionId]);

  useEffect(() => {
    const checkFullscreen = () => {
      const isDomFullscreen = Boolean(document.fullscreenElement);
      const isWindowFullscreen =
        typeof window !== "undefined" &&
        window.innerHeight >= window.screen.height - 2 &&
        window.innerWidth >= window.screen.width - 2;
      if (isDomFullscreen || isWindowFullscreen) {
        setMode("sidebar");
      }
    };
    checkFullscreen();
    document.addEventListener("fullscreenchange", checkFullscreen);
    window.addEventListener("resize", checkFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", checkFullscreen);
      window.removeEventListener("resize", checkFullscreen);
    };
  }, []);

  useEffect(() => {
    fetch("/api/admin/ai", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        setHasServerKey(Boolean(data.hasServerKey));
        if (Array.isArray(data.models) && data.models.length > 0) {
          setModels(data.models);
          setSelectedModel((prev) => {
            const exists = data.models.some((m: GroqModelOption) => m.id === prev);
            return exists ? prev : data.defaultModel || data.models[0].id;
          });
        } else if (data.defaultModel) {
          setSelectedModel((prev) => prev || data.defaultModel);
        }
      })
      .catch(() => setHasServerKey(false));
  }, []);

  useEffect(() => {
    if (!historyOpen) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, loading, bottomOpen, mode, historyOpen]);

  const handleSaveCustomKey = (val: string) => {
    setCustomApiKey(val);
    if (val.trim()) {
      window.sessionStorage.setItem(SESSION_KEY_STORAGE, val.trim());
    } else {
      window.sessionStorage.removeItem(SESSION_KEY_STORAGE);
    }
  };

  const handleNewChat = () => {
    const existingEmpty = sessions.find((s) => s.messages.length === 0);
    if (existingEmpty) {
      setActiveSessionId(existingEmpty.id);
      setHistoryOpen(false);
      if (mode === "bottom") setBottomOpen(true);
      return;
    }
    const created: ChatSession = {
      id: makeSessionId(),
      title: "New chat",
      updatedAt: new Date().toISOString(),
      messages: [],
    };
    setSessions((prev) => [created, ...prev].slice(0, MAX_SAVED_CHATS));
    setActiveSessionId(created.id);
    setHistoryOpen(false);
    if (mode === "bottom") setBottomOpen(true);
  };

  const handleSelectChat = (id: string) => {
    setActiveSessionId(id);
    setHistoryOpen(false);
    if (mode === "bottom") setBottomOpen(true);
  };

  const handleDeleteChat = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== id);
      if (remaining.length === 0) {
        const fresh: ChatSession = {
          id: makeSessionId(),
          title: "New chat",
          updatedAt: new Date().toISOString(),
          messages: [],
        };
        setActiveSessionId(fresh.id);
        return [fresh];
      }
      if (id === activeSessionId) {
        setActiveSessionId(remaining[0].id);
      }
      return remaining;
    });
  };

  const updateActiveSession = (
    updater: (session: ChatSession) => ChatSession
  ) => {
    setSessions((prev) =>
      prev.map((s) => (s.id === activeSession.id ? updater(s) : s))
    );
  };

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    setHistoryOpen(false);
    if (mode === "bottom") {
      setBottomOpen(true);
    }

    const userMsg: UiMessage = {
      id: nextId("user"),
      role: "user",
      content: trimmed,
    };

    const nextHistory = [...messages, userMsg];
    const now = new Date().toISOString();
    updateActiveSession((s) => ({
      ...s,
      title: s.title === "New chat" ? summarizeTitle(trimmed) : s.title,
      updatedAt: now,
      messages: nextHistory,
    }));
    setLoading(true);
    setIsWrapping(false);

    try {
      const apiMessages = nextHistory
        .filter((m) => !m.error)
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await fetch("/api/admin/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: apiMessages,
          model: selectedModel,
          apiKey: customApiKey.trim() || undefined,
          pollId,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        updateActiveSession((s) => ({
          ...s,
          updatedAt: new Date().toISOString(),
          messages: [
            ...s.messages,
            {
              id: nextId("err"),
              role: "assistant",
              content: data.error || "Something went wrong calling Groq.",
              error: true,
            },
          ],
        }));
        return;
      }

      const pendingApprovals: PendingApprovalItem[] = Array.isArray(
        data.pendingApprovals
      )
        ? data.pendingApprovals.map(
            (p: {
              id: string;
              tool: string;
              args: Record<string, unknown>;
              title: string;
              description: string;
            }) => ({
              ...p,
              approval: { id: p.id },
              state: "approval-requested" as const,
            })
          )
        : [];

      const turnUsage: TokenUsage | undefined = data.usage;

      updateActiveSession((s) => ({
        ...s,
        updatedAt: new Date().toISOString(),
        usage: turnUsage
          ? {
              inputTokens: (s.usage?.inputTokens ?? 0) + (turnUsage.inputTokens ?? 0),
              outputTokens: (s.usage?.outputTokens ?? 0) + (turnUsage.outputTokens ?? 0),
              reasoningTokens:
                (s.usage?.reasoningTokens ?? 0) + (turnUsage.reasoningTokens ?? 0),
              totalTokens: (s.usage?.totalTokens ?? 0) + (turnUsage.totalTokens ?? 0),
            }
          : s.usage,
        messages: [
          ...s.messages,
          {
            id: nextId("ai"),
            role: "assistant",
            content: data.reply,
            reasoning: data.reasoning || undefined,
            actions: Array.isArray(data.actions) ? data.actions : [],
            approvals: pendingApprovals.length > 0 ? pendingApprovals : undefined,
          },
        ],
      }));

      if (data.mutated || (Array.isArray(data.actions) && data.actions.length > 0)) {
        await onMutated();
      }
    } catch {
      updateActiveSession((s) => ({
        ...s,
        updatedAt: new Date().toISOString(),
        messages: [
          ...s.messages,
          {
            id: nextId("err"),
            role: "assistant",
            content: "Network error reaching /api/admin/ai.",
            error: true,
          },
        ],
      }));
    } finally {
      setLoading(false);
    }
  };

  const handleApprovalDecision = async (
    messageId: string,
    approvalItem: PendingApprovalItem,
    approved: boolean
  ) => {
    if (executingApprovalId) return;

    if (!approved) {
      updateActiveSession((s) => ({
        ...s,
        messages: s.messages.map((m) =>
          m.id !== messageId
            ? m
            : {
                ...m,
                approvals: m.approvals?.map((a) =>
                  a.id !== approvalItem.id
                    ? a
                    : {
                        ...a,
                        approval: { id: a.id, approved: false },
                        state: "output-denied",
                      }
                ),
              }
        ),
      }));
      return;
    }

    setExecutingApprovalId(approvalItem.id);
    try {
      const res = await fetch("/api/admin/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "execute_tools",
          toolCalls: [
            {
              id: approvalItem.id,
              tool: approvalItem.tool,
              args: approvalItem.args,
            },
          ],
          pollId,
        }),
      });
      const data = await res.json();
      const actionResult = Array.isArray(data.actions) ? data.actions[0] : null;

      updateActiveSession((s) => ({
        ...s,
        messages: s.messages.map((m) =>
          m.id !== messageId
            ? m
            : {
                ...m,
                approvals: m.approvals?.map((a) =>
                  a.id !== approvalItem.id
                    ? a
                    : {
                        ...a,
                        approval: { id: a.id, approved: true },
                        state: "output-available",
                        resultSummary: actionResult?.summary,
                      }
                ),
              }
        ),
      }));

      if (data.mutated || (Array.isArray(data.actions) && data.actions.length > 0)) {
        await onMutated();
      }
    } finally {
      setExecutingApprovalId(null);
    }
  };

  const keyReady = Boolean(hasServerKey || customApiKey.trim());
  const pastChats = sessions.filter((s) => s.messages.length > 0);

  const modelOptions =
    models.length > 0
      ? models
      : [
          { id: "openai/gpt-oss-120b", label: "GPT-OSS 120B", description: "" },
          { id: "openai/gpt-oss-20b", label: "GPT-OSS 20B", description: "" },
          { id: "qwen/qwen3.8-27b", label: "Qwen 3.8 27B", description: "" },
        ];

  const historyList = (
    <div className="flex flex-1 flex-col gap-1.5 overflow-y-auto p-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
      {pastChats.length === 0 ? (
        <p className="py-6 text-center text-xs text-[#71717A]">
          No past chats yet. Start a conversation below!
        </p>
      ) : (
        pastChats.map((chat) => {
          const isActive = chat.id === activeSession?.id;
          return (
            <div
              key={chat.id}
              role="button"
              tabIndex={0}
              onClick={() => handleSelectChat(chat.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") handleSelectChat(chat.id);
              }}
              className={`group flex cursor-pointer items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-left transition ${
                isActive
                  ? "border-white/20 bg-white/[0.08] text-white"
                  : "border-white/[0.06] bg-white/[0.02] text-[#A1A1AA] hover:border-white/15 hover:text-white"
              }`}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium">{chat.title}</p>
                <p className="text-[10px] text-[#71717A]">
                  {chat.messages.length} msgs · {formatShortTime(chat.updatedAt)}
                </p>
              </div>
              <button
                type="button"
                title="Delete chat"
                onClick={(e) => handleDeleteChat(chat.id, e)}
                className="rounded-full p-1 text-[#71717A] opacity-0 transition hover:bg-white/10 hover:text-white group-hover:opacity-100"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          );
        })
      )}
    </div>
  );

  const messageList = (
    <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
      {messages.length === 0 ? (
        <div className="flex flex-col gap-2 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-3.5 text-xs text-[#A1A1AA]">
          <p className="font-medium text-white">
            Ask Kairo to ideate or edit {pollTitle ? `"${pollTitle}"` : "this form"} directly.
          </p>
          <p>
            Try: &ldquo;Add 3 pulse-check questions&rdquo;, &ldquo;Brainstorm witty taglines&rdquo;,
            or &ldquo;Add Sarah and David as respondents&rdquo;.
          </p>
        </div>
      ) : (
        messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col gap-2 ${
              msg.role === "user" ? "items-end" : "items-start"
            }`}
          >
            {/* Official shadcn ChainOfThought for reasoning + inspected steps */}
            {msg.role === "assistant" &&
              (msg.reasoning || (msg.actions && msg.actions.length > 0)) && (
                <ChainOfThought defaultOpen={false} className="w-full max-w-[95%]">
                  <ChainOfThoughtHeader>
                    Thought
                    {msg.actions && msg.actions.length > 0
                      ? ` · ${msg.actions.length} step${msg.actions.length > 1 ? "s" : ""}`
                      : ""}
                  </ChainOfThoughtHeader>
                  <ChainOfThoughtContent>
                    {msg.reasoning && (
                      <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-2.5 text-[11px] leading-relaxed whitespace-pre-wrap text-[#A1A1AA]">
                        {msg.reasoning}
                      </div>
                    )}
                    {msg.actions?.map((act) => (
                      <ChainOfThoughtStep
                        key={act.id}
                        icon={act.tool.startsWith("get_") ? Search : Wrench}
                        label={act.summary}
                        description={act.tool}
                        status={act.ok ? "complete" : "active"}
                      />
                    ))}
                  </ChainOfThoughtContent>
                </ChainOfThought>
              )}

            <div
              className={`max-w-[92%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                msg.role === "user"
                  ? "bg-[#FAFAFA] text-[#09090B]"
                  : msg.error
                    ? "border border-red-500/40 bg-red-500/10 text-red-200"
                    : "border border-white/[0.08] bg-[#18181B] text-[#FAFAFA]"
              }`}
            >
              {msg.role === "assistant" && (
                <div className="mb-1 flex items-center gap-1.5 text-[10px] font-medium text-[#71717A]">
                  <AiEmblem className="h-3 w-3" />
                  <span>Kairo</span>
                </div>
              )}
              {msg.content}
            </div>

            {/* Official shadcn Confirmation for mutating actions */}
            {msg.approvals &&
              msg.approvals.map((item) => (
                <Confirmation
                  key={item.id}
                  approval={item.approval}
                  state={item.state}
                  className="w-full max-w-[95%] rounded-2xl border-white/10 bg-[#111113]"
                >
                  <ConfirmationTitle className="flex items-start gap-2.5 text-xs">
                    <Terminal className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#A1A1AA]" />
                    <div className="space-y-0.5">
                      <p className="font-medium text-white">{item.title}</p>
                      <p className="text-[11px] text-[#A1A1AA]">{item.description}</p>
                    </div>
                  </ConfirmationTitle>

                  <ConfirmationRequest>
                    <ConfirmationActions>
                      <ConfirmationAction
                        variant="outline"
                        size="sm"
                        className="rounded-full"
                        disabled={executingApprovalId === item.id}
                        onClick={() => handleApprovalDecision(msg.id, item, false)}
                      >
                        Deny
                      </ConfirmationAction>
                      <ConfirmationAction
                        variant="default"
                        size="sm"
                        className="rounded-full"
                        disabled={executingApprovalId === item.id}
                        onClick={() => handleApprovalDecision(msg.id, item, true)}
                      >
                        {executingApprovalId === item.id ? "Applying..." : "Approve"}
                      </ConfirmationAction>
                    </ConfirmationActions>
                  </ConfirmationRequest>

                  <ConfirmationAccepted>
                    <p className="text-[11px] text-emerald-400">
                      Approved{item.resultSummary ? ` · ${item.resultSummary}` : ""}
                    </p>
                  </ConfirmationAccepted>

                  <ConfirmationRejected>
                    <p className="text-[11px] text-[#A1A1AA]">Action denied</p>
                  </ConfirmationRejected>
                </Confirmation>
              ))}
          </div>
        ))
      )}

      {loading && (
        <ChainOfThought defaultOpen className="w-full max-w-[95%]">
          <ChainOfThoughtHeader>Thinking…</ChainOfThoughtHeader>
          <ChainOfThoughtContent>
            <ChainOfThoughtStep
              label="Inspecting form state & planning response"
              status="active"
            />
          </ChainOfThoughtContent>
        </ChainOfThought>
      )}
      <div ref={bottomRef} />
    </div>
  );

  const formatCompactTokens = (n: number) =>
    new Intl.NumberFormat("en-US", {
      notation: "compact",
      maximumFractionDigits: 1,
    })
      .format(n)
      .toLowerCase();

  const avgTokensPerMsg =
    messages.length > 0 && sessionUsage.totalTokens > 0
      ? Math.max(400, Math.round(sessionUsage.totalTokens / messages.length))
      : 1200;
  const remainingTokens = Math.max(0, MODEL_CONTEXT_WINDOW - sessionUsage.totalTokens);
  const messagesLeft = Math.floor(remainingTokens / avgTokensPerMsg);
  const estimatedTotalMessages = Math.max(1, messages.length + messagesLeft);
  const contextUsedPct = Math.min(
    100,
    Math.round((messages.length / estimatedTotalMessages) * 100)
  );

  const contextUsagePill = (
    <Context
      usedTokens={sessionUsage.totalTokens}
      maxTokens={MODEL_CONTEXT_WINDOW}
      usage={
        sessionUsage as unknown as React.ComponentProps<typeof Context>["usage"]
      }
      modelId={selectedModel}
    >
      <ContextTrigger>
        <button
          type="button"
          className="inline-flex h-7 items-center rounded-full border border-white/10 bg-white/[0.04] px-2.5 text-[11px] font-medium text-[#E4E4E7] transition hover:bg-white/[0.08]"
        >
          ~{messagesLeft} msgs left
        </button>
      </ContextTrigger>
      <ContextContent
        side="top"
        align="end"
        className="w-64 divide-y-0 rounded-2xl border border-white/10 bg-[#161618] p-4 shadow-2xl"
      >
        <ContextContentHeader className="space-y-2.5 p-0">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-white">Context Window</span>
            <span className="tabular-nums text-[#A1A1AA]">
              ~{messagesLeft} msgs left
            </span>
          </div>
          <Progress
            value={contextUsedPct}
            className="h-1.5 bg-white/10"
          />
        </ContextContentHeader>
        <ContextContentBody className="space-y-1.5 p-0 pt-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#A1A1AA]">Messages left</span>
            <span className="tabular-nums text-white">~{messagesLeft}</span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#A1A1AA]">Messages in chat</span>
            <span className="tabular-nums text-white">{messages.length}</span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#A1A1AA]">Tokens used</span>
            <span className="tabular-nums text-white">
              {formatCompactTokens(sessionUsage.totalTokens)} /{" "}
              {formatCompactTokens(MODEL_CONTEXT_WINDOW)}
            </span>
          </div>
        </ContextContentBody>
      </ContextContent>
    </Context>
  );

  const showFullOptions = (compact: boolean) =>
    compact || bottomOpen || isWrapping || modelSelectOpen;

  const renderPromptInput = (compact: boolean) => {
    const expanded = showFullOptions(compact);
    const wide = compact || bottomOpen || isWrapping;
    return (
      <div
        className={
          compact
            ? "w-full"
            : `pointer-events-auto w-full rounded-[28px] p-[1.5px] kairo-neon-border transition-[max-width] duration-300 ease-out ${
                wide ? "max-w-4xl" : "max-w-xl"
              }`
        }
      >
        <PromptInput
          onSubmit={({ text }) => sendMessage(text)}
          className={
            compact
              ? "w-full rounded-3xl border border-white/10 bg-[#09090B] [&>[data-slot=input-group]]:!h-auto [&>[data-slot=input-group]]:!flex-col [&>[data-slot=input-group]]:!items-stretch [&>[data-slot=input-group]]:rounded-3xl"
              : "w-full rounded-[26.5px] border-0 bg-[#111113] [&>[data-slot=input-group]]:!h-auto [&>[data-slot=input-group]]:!flex-col [&>[data-slot=input-group]]:!items-stretch [&>[data-slot=input-group]]:rounded-[26.5px] [&>[data-slot=input-group]]:border-0"
          }
        >
          <PromptInputBody className="!flex w-full flex-row items-center gap-2.5 px-3 py-2">
            <PromptInputTextarea
              rows={1}
              onChange={(e) => {
                const el = e.currentTarget;
                const val = el.value;
                el.style.height = "auto";
                el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
                if (!val.trim()) {
                  el.style.height = "auto";
                  setIsWrapping(false);
                } else if (el.scrollHeight > 44 || val.includes("\n")) {
                  setIsWrapping(true);
                }
              }}
              placeholder={
                keyReady
                  ? `Ask Kairo to ideate or edit ${pollTitle || "this form"}...`
                  : "Paste Groq key in chat or ask Kairo..."
              }
              disabled={loading}
              className="!field-sizing-fixed !min-h-[36px] max-h-40 !w-full flex-1 px-2 py-2 text-sm leading-5 text-white placeholder:text-[#71717A] [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
            />
            {!expanded && (
              <div className="flex shrink-0 items-center gap-1">
                <PromptInputButton
                  title={bottomOpen ? "Hide chat" : "Show chat"}
                  onClick={() => setBottomOpen((o) => !o)}
                  className="h-8 w-8 rounded-full text-[#A1A1AA] hover:bg-white/10 hover:text-white"
                >
                  {bottomOpen ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronUp className="h-4 w-4" />
                  )}
                </PromptInputButton>

                <PromptInputButton
                  title="Move to right sidebar"
                  onClick={() => setMode("sidebar")}
                  className="hidden h-8 w-8 rounded-full text-[#A1A1AA] hover:bg-white/10 hover:text-white lg:inline-flex"
                >
                  <PanelRight className="h-4 w-4" />
                </PromptInputButton>

                <PromptInputSubmit
                  status={loading ? "submitted" : undefined}
                  className="h-9 w-9 shrink-0 rounded-full bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7]"
                />
              </div>
            )}
          </PromptInputBody>

          <div
            className={`grid w-full transition-[grid-template-rows,opacity] duration-300 ease-out ${
              expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0 pointer-events-none"
            }`}
          >
            <div className="overflow-hidden">
              <PromptInputFooter className="px-3 pb-2.5 pt-0">
                <PromptInputTools className="gap-1.5">
                  <PromptInputButton
                    title="New chat"
                    onClick={handleNewChat}
                    className="h-7 w-7 rounded-full text-[#A1A1AA] hover:text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </PromptInputButton>

                  <PromptInputButton
                    title="Past chats"
                    onClick={() => {
                      if (!compact) setBottomOpen(true);
                      setHistoryOpen((h) => !h);
                    }}
                    className={`h-7 w-7 rounded-full ${
                      historyOpen ? "bg-white/10 text-white" : "text-[#A1A1AA] hover:text-white"
                    }`}
                  >
                    <History className="h-3.5 w-3.5" />
                  </PromptInputButton>

                  <PromptInputSelect
                    value={selectedModel}
                    onValueChange={(val) => {
                      setSelectedModel(val);
                      try {
                        window.localStorage.setItem("forma_kairo_model", val);
                      } catch {
                        // ignore
                      }
                    }}
                    onOpenChange={setModelSelectOpen}
                  >
                    <PromptInputSelectTrigger className="h-7 rounded-full border border-white/10 bg-white/[0.04] px-2.5 text-[11px] text-[#E4E4E7]">
                      <PromptInputSelectValue />
                    </PromptInputSelectTrigger>
                    <PromptInputSelectContent className="rounded-2xl">
                      {modelOptions.map((m) => (
                        <PromptInputSelectItem key={m.id} value={m.id}>
                          {m.label}
                        </PromptInputSelectItem>
                      ))}
                    </PromptInputSelectContent>
                  </PromptInputSelect>

                  {contextUsagePill}
                </PromptInputTools>

                <div className="flex items-center gap-1.5">
                  {!compact && (
                    <>
                      <PromptInputButton
                        title={bottomOpen ? "Hide chat" : "Show chat"}
                        onClick={() => setBottomOpen((o) => !o)}
                        className="h-7 w-7 rounded-full text-[#A1A1AA] hover:text-white"
                      >
                        {bottomOpen ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronUp className="h-3.5 w-3.5" />
                        )}
                      </PromptInputButton>

                      <PromptInputButton
                        title="Move to right sidebar"
                        onClick={() => setMode("sidebar")}
                        className="hidden h-7 w-7 rounded-full text-[#A1A1AA] hover:text-white lg:inline-flex"
                      >
                        <PanelRight className="h-3.5 w-3.5" />
                      </PromptInputButton>
                    </>
                  )}

                  <PromptInputSubmit
                    status={loading ? "submitted" : undefined}
                    className="h-7 w-7 rounded-full bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7]"
                  />
                </div>
              </PromptInputFooter>
            </div>
          </div>
        </PromptInput>
      </div>
    );
  };

  // Shadcn Double Sidebar (Right Inset Sidebar)
  if (mode === "sidebar") {
    return (
      <Sidebar side="right" variant="inset" className="hidden lg:flex">
        <SidebarHeader>
          <div className="flex items-center justify-between">
            <div className="flex min-w-0 items-center gap-2">
              <AiEmblem className="h-4 w-4 shrink-0 text-[#FAFAFA]" />
              <span className="truncate text-sm font-semibold">Kairo</span>
              <Badge variant={keyReady ? "default" : "secondary"} className="text-[10px]">
                {keyReady ? "Ready" : "No Key"}
              </Badge>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 rounded-full text-[#A1A1AA] hover:text-white"
                title="Dock to bottom textbox"
                onClick={() => setMode("bottom")}
              >
                <PanelBottom className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {!hasServerKey && (
            <div className="flex items-center gap-1.5 pt-1">
              <KeyRound className="h-3 w-3 shrink-0 text-[#71717A]" />
              <Input
                type="password"
                value={customApiKey}
                onChange={(e) => handleSaveCustomKey(e.target.value)}
                placeholder="Paste Groq API key (gsk_...)"
                className="h-7 rounded-full border-white/10 bg-[#09090B] text-[11px]"
              />
            </div>
          )}
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup className="flex-1">
            <SidebarGroupLabel>
              {historyOpen ? `Past Chats (${pastChats.length})` : activeSession?.title || "Assistant"}
            </SidebarGroupLabel>
            {historyOpen ? historyList : messageList}
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter>{renderPromptInput(true)}</SidebarFooter>
      </Sidebar>
    );
  }

  // Bottom Floating PromptInput Mode
  return (
    <div
      ref={dockRef}
      className="pointer-events-none fixed inset-x-0 bottom-4 z-30 flex flex-col items-center px-4"
    >
      {bottomOpen && (
        <div className="pointer-events-auto mb-2 flex max-h-88 w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-white/[0.1] bg-[#111113]/95 shadow-2xl backdrop-blur-md">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-3.5 py-2">
            <div className="flex items-center gap-2">
              <AiEmblem className="h-3.5 w-3.5 text-[#FAFAFA]" />
              <span className="text-xs font-semibold">
                {historyOpen ? "Past Chats" : activeSession?.title || "Kairo"}
              </span>
              <Badge variant={keyReady ? "default" : "secondary"} className="text-[10px]">
                {keyReady ? "Ready" : "No Key"}
              </Badge>
            </div>
            <div className="flex items-center gap-1">
              {!hasServerKey && (
                <Input
                  type="password"
                  value={customApiKey}
                  onChange={(e) => handleSaveCustomKey(e.target.value)}
                  placeholder="gsk_..."
                  className="h-6 w-28 rounded-full border-white/10 bg-[#09090B] text-[11px]"
                />
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-6 w-6 rounded-full text-[#A1A1AA] hover:text-white"
                title="Collapse"
                onClick={() => setBottomOpen(false)}
              >
                <X className="h-3 w-3" />
              </Button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-3 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
            {historyOpen ? historyList : messageList}
          </div>
        </div>
      )}

      {renderPromptInput(false)}
    </div>
  );
}
