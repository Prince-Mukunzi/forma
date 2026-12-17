"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  KeyRound,
  Loader2,
  Send,
  Sparkles,
  Trash2,
  Wrench,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface AgentActionLog {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
  summary: string;
}

interface UiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  actions?: AgentActionLog[];
  error?: boolean;
}

interface GroqModelOption {
  id: string;
  label: string;
  description: string;
}

interface AdminAiStudioProps {
  pollId?: string;
  pollTitle?: string;
  onMutated: () => Promise<void> | void;
}

const QUICK_PROMPTS = [
  "Brainstorm 5 creative, warm fellowship award categories with descriptions.",
  "Inspect our current awards and suggest punchier nominee taglines, then apply them if they look good.",
  "Create a new category called 'Unsung Hero' with a heartfelt description.",
  "Give me a quick status check on participation and how many ballots are left.",
];

const SESSION_KEY_STORAGE = "ff_groq_api_key";

export function AdminAiStudio({ pollId, pollTitle, onMutated }: AdminAiStudioProps) {
  const [hasServerKey, setHasServerKey] = useState<boolean | null>(null);
  const [customApiKey, setCustomApiKey] = useState(() => {
    if (typeof window === "undefined") return "";
    return window.sessionStorage.getItem(SESSION_KEY_STORAGE) ?? "";
  });
  const [models, setModels] = useState<GroqModelOption[]>([]);
  const [selectedModel, setSelectedModel] = useState("llama-3.3-70b-versatile");

  const [messages, setMessages] = useState<UiMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "Hi! I'm your Groq-powered Fellowship AI Studio. I can brainstorm award categories, craft nominee taglines, and directly update your live event config, categories, nominees, and member roster. What would you like to ideate or change?",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const msgCounterRef = useRef(0);
  const nextId = (prefix: string) => {
    msgCounterRef.current += 1;
    return `${prefix}-${msgCounterRef.current}`;
  };

  useEffect(() => {
    fetch("/api/admin/ai", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        setHasServerKey(Boolean(data.hasServerKey));
        if (Array.isArray(data.models)) setModels(data.models);
        if (data.defaultModel) setSelectedModel(data.defaultModel);
      })
      .catch(() => {
        setHasServerKey(false);
      });
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const handleSaveCustomKey = (val: string) => {
    setCustomApiKey(val);
    if (val.trim()) {
      window.sessionStorage.setItem(SESSION_KEY_STORAGE, val.trim());
    } else {
      window.sessionStorage.removeItem(SESSION_KEY_STORAGE);
    }
  };

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const userMsg: UiMessage = {
      id: nextId("user"),
      role: "user",
      content: trimmed,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    setLoading(true);

    try {
      const apiMessages = nextHistory
        .filter((m) => m.id !== "welcome" && !m.error)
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
        setMessages((prev) => [
          ...prev,
          {
            id: nextId("err"),
            role: "assistant",
            content: data.error || "Something went wrong calling Groq.",
            error: true,
          },
        ]);
        return;
      }

      const assistantMsg: UiMessage = {
        id: nextId("ai"),
        role: "assistant",
        content: data.reply,
        actions: Array.isArray(data.actions) ? data.actions : [],
      };
      setMessages((prev) => [...prev, assistantMsg]);

      if (data.mutated) {
        await onMutated();
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: nextId("err"),
          role: "assistant",
          content: "Network error reaching /api/admin/ai.",
          error: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleClearChat = () => {
    setMessages([
      {
        id: "welcome",
        role: "assistant",
        content:
          "Fresh session started. Ask me to brainstorm ideas or make live changes to your awards, nominees, members, or event settings.",
      },
    ]);
  };

  const keyReady = Boolean(hasServerKey || customApiKey.trim());

  return (
    <div className="space-y-4">
      {/* Top Config Card */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4" />
                Groq AI Studio
                {pollTitle && (
                  <Badge variant="outline" className="font-normal text-[11px]">
                    {pollTitle}
                  </Badge>
                )}
              </CardTitle>
              <CardDescription>
                Ideate awards, craft taglines, and let the AI directly edit categories, nominees,
                members, and event config.
              </CardDescription>
            </div>

            <div className="flex items-center gap-2">
              <Badge variant={keyReady ? "default" : "secondary"}>
                {hasServerKey
                  ? "Server Key Active"
                  : customApiKey.trim()
                    ? "Session Key Active"
                    : "API Key Needed"}
              </Badge>
              <Button variant="outline" size="sm" onClick={handleClearChat}>
                <Trash2 className="h-3.5 w-3.5" />
                Reset Chat
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">Model</span>
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="h-9 rounded-full border border-border bg-background px-2.5 text-xs font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            >
              {(models.length > 0
                ? models
                : [{ id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B", description: "" }]
              ).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          {!hasServerKey && (
            <div className="flex flex-1 items-center gap-2 sm:max-w-sm">
              <KeyRound className="h-4 w-4 shrink-0 text-muted-foreground" />
              <Input
                type="password"
                value={customApiKey}
                onChange={(e) => handleSaveCustomKey(e.target.value)}
                placeholder="Paste Groq API key (gsk_...) or set GROQ_API_KEY"
                className="h-9 text-xs"
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Quick Ideation / Action Prompts */}
      <div className="flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={loading}
            onClick={() => sendMessage(prompt)}
            className="rounded-full border border-border bg-card px-3 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-50"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Chat Area */}
      <Card className="flex flex-col">
        <CardContent className="flex h-[460px] flex-col gap-4 overflow-y-auto p-4">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col gap-2 ${
                msg.role === "user" ? "items-end" : "items-start"
              }`}
            >
              <div
                className={`max-w-[85%] rounded-full px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === "user"
                    ? "bg-primary text-primary-foreground"
                    : msg.error
                      ? "border border-destructive/40 bg-destructive/10 text-foreground"
                      : "border border-border bg-secondary/50 text-foreground"
                }`}
              >
                {msg.role === "assistant" && (
                  <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                    <Bot className="h-3.5 w-3.5" />
                    <span>Faithfound AI</span>
                  </div>
                )}
                {msg.content}
              </div>

              {msg.actions && msg.actions.length > 0 && (
                <div className="flex max-w-[85%] flex-col gap-1.5 rounded-full border border-border bg-card p-2.5 text-xs">
                  <div className="flex items-center gap-1.5 font-medium text-muted-foreground">
                    <Wrench className="h-3.5 w-3.5" />
                    <span>App actions executed ({msg.actions.length})</span>
                  </div>
                  {msg.actions.map((act) => (
                    <div key={act.id} className="flex items-start gap-2">
                      {act.ok ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      ) : (
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                      )}
                      <div className="min-w-0">
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {act.tool}
                        </span>
                        <span className="mx-1.5 text-muted-foreground">·</span>
                        <span className="text-foreground">{act.summary}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Thinking and running tools via Groq...</span>
            </div>
          )}
          <div ref={bottomRef} />
        </CardContent>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="flex items-center gap-2 border-t border-border p-3"
        >
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask to brainstorm ideas or make changes (e.g. 'Add 2 categories for humor and hospitality')..."
            disabled={loading}
          />
          <Button type="submit" disabled={loading || !input.trim()}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Send
          </Button>
        </form>
      </Card>
    </div>
  );
}
