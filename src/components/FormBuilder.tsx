"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlignLeftIcon,
  ArrowDown01Icon,
  ArrowUp01Icon,
  CheckListIcon,
  ComputerIcon,
  Copy01Icon,
  Copy02Icon,
  Delete02Icon,
  Globe02Icon,
  LinkSquare01Icon,
  PlusSignIcon,
  RadioButtonIcon,
  SmartPhone01Icon,
  SquareLock02Icon,
  StarIcon,
  TextIcon,
  Tick02Icon,
  ToggleOnIcon,
} from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";
import { AppIcon } from "@/components/AppIcon";
import { CommandPalette, type CommandItem } from "@/components/CommandPalette";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import type { IdentityMode, Poll, PollQuestion, QuestionType } from "@/lib/types";

interface FormBuilderProps {
  poll: Poll;
  questions: PollQuestion[];
  participantsCount: number;
  onRefresh: () => Promise<void>;
}

const QUESTION_TYPES: {
  type: QuestionType;
  label: string;
  icon: IconSvgElement;
}[] = [
  { type: "single_choice", label: "Single Choice", icon: RadioButtonIcon },
  { type: "multiple_choice", label: "Checkboxes", icon: CheckListIcon },
  { type: "short_text", label: "Short Answer", icon: TextIcon },
  { type: "long_text", label: "Paragraph", icon: AlignLeftIcon },
  { type: "rating", label: "Rating (1–5)", icon: StarIcon },
  { type: "yes_no", label: "Yes / No", icon: ToggleOnIcon },
];

export function FormBuilder({
  poll,
  questions,
  participantsCount,
  onRefresh,
}: FormBuilderProps) {
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [removingOption, setRemovingOption] = useState<string | null>(null);
  const [removePaletteOpen, setRemovePaletteOpen] = useState(false);
  const dirtyQIdsRef = useRef<Set<string>>(new Set());
  const [viewMode, setViewMode] = useState<"split" | "editor" | "preview">("split");
  const [previewDevice, setPreviewDevice] = useState<"mobile" | "desktop">("mobile");
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(
    questions[0]?.id ?? null
  );
  const [copiedLink, setCopiedLink] = useState(false);

  const [titleDraft, setTitleDraft] = useState(poll.title);
  const [descDraft, setDescDraft] = useState(poll.description);
  const [headlineDraft, setHeadlineDraft] = useState(poll.welcome_headline);

  const [qDrafts, setQDrafts] = useState<
    Record<
      string,
      {
        title: string;
        description: string;
        special_instruction: string;
        min_selections: string;
        max_selections: string;
      }
    >
  >({});
  const [customRuleIds, setCustomRuleIds] = useState<Record<string, boolean>>({});
  const [newOptionLabels, setNewOptionLabels] = useState<Record<string, string>>({});
  const [previewAnswers, setPreviewAnswers] = useState<Record<string, string | string[] | number>>(
    {}
  );

  useEffect(() => {
    setTitleDraft(poll.title);
    setDescDraft(poll.description);
    setHeadlineDraft(poll.welcome_headline);
  }, [poll.id, poll.title, poll.description, poll.welcome_headline]);

  useEffect(() => {
    setQDrafts((prev) => {
      const next: typeof prev = {};
      for (const q of questions) {
        if (dirtyQIdsRef.current.has(q.id) && prev[q.id]) {
          next[q.id] = prev[q.id];
        } else {
          next[q.id] = {
            title: q.title,
            description: q.description,
            special_instruction: q.special_instruction ?? "",
            min_selections: q.min_selections != null ? String(q.min_selections) : "",
            max_selections: q.max_selections != null ? String(q.max_selections) : "",
          };
        }
      }
      return next;
    });
  }, [questions]);

  const publicUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/vote?poll=${poll.slug}`
      : `/vote?poll=${poll.slug}`;

  const handleSyncRespondents = async (questionId?: string) => {
    setSyncingId(questionId ?? "all");
    try {
      await fetch(`/api/admin/polls/${poll.id}/sync-respondents`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(questionId ? { questionId } : {}),
      });
      await onRefresh();
    } finally {
      setSyncingId(null);
    }
  };

  const uniqueOptionLabels = React.useMemo(() => {
    const seen = new Map<string, string>();
    for (const q of questions) {
      for (const opt of q.options) {
        const key = opt.label.trim().toLowerCase();
        if (key && !seen.has(key)) {
          seen.set(key, opt.label.trim());
        }
      }
    }
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
  }, [questions]);

  const handleRemoveOptionFromAll = async (label: string) => {
    setRemovingOption(label);
    try {
      await fetch(`/api/admin/polls/${poll.id}/remove-option`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label }),
      });
      await onRefresh();
    } finally {
      setRemovingOption(null);
    }
  };

  const handleCopyPublicUrl = () => {
    navigator.clipboard.writeText(publicUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const handlePatchPoll = async (updates: Partial<Poll>) => {
    await fetch(`/api/admin/polls/${poll.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
    await onRefresh();
  };

  const handleMakePublic = async () => {
    await handlePatchPoll({
      status: poll.status === "open" ? "closed" : "open",
    });
  };

  const handleQuickAddQuestion = async (
    type: QuestionType,
    preset?: {
      title?: string;
      description?: string;
      min_selections?: number | null;
      max_selections?: number | null;
      special_instruction?: string | null;
    }
  ) => {
    const defaultTitles: Record<QuestionType, string> = {
      single_choice: "Untitled Multiple Choice",
      multiple_choice: "Untitled Checkboxes",
      short_text: "Untitled Short Question",
      long_text: "Untitled Open-Ended Question",
      rating: "How would you rate this?",
      yes_no: "Yes or No Question",
    };

    const res = await fetch("/api/admin/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        poll_id: poll.id,
        title: preset?.title ?? defaultTitles[type],
        description: preset?.description ?? "",
        question_type: type,
        required: true,
        min_selections: preset?.min_selections ?? null,
        max_selections: preset?.max_selections ?? null,
        special_instruction: preset?.special_instruction ?? null,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      if (type === "single_choice" || type === "multiple_choice") {
        await fetch("/api/admin/nominees", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question_id: data.question.id, label: "Option 1" }),
        });
        await fetch("/api/admin/nominees", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question_id: data.question.id, label: "Option 2" }),
        });
      }
      setActiveQuestionId(data.question.id);
      await onRefresh();
    }
  };

  const handleSaveQuestion = async (
    questionId: string,
    updates: Partial<{
      title: string;
      description: string;
      question_type: QuestionType;
      required: boolean;
      min_selections: number | null;
      max_selections: number | null;
      special_instruction: string | null;
    }>
  ) => {
    await fetch(`/api/admin/categories/${questionId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
    dirtyQIdsRef.current.delete(questionId);
    await onRefresh();
  };

  const handleDuplicateQuestion = async (q: PollQuestion) => {
    const res = await fetch("/api/admin/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        poll_id: poll.id,
        title: `${q.title} (Copy)`,
        description: q.description,
        question_type: q.question_type,
        required: q.required,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      for (const opt of q.options) {
        await fetch("/api/admin/nominees", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            question_id: data.question.id,
            label: opt.label,
            description: opt.description,
          }),
        });
      }
      setActiveQuestionId(data.question.id);
      await onRefresh();
    }
  };

  const handleReorder = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= questions.length) return;
    const reordered = [...questions];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    await fetch("/api/admin/categories/reorder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderedIds: reordered.map((q) => q.id) }),
    });
    await onRefresh();
  };

  const handleMoveToPosition = async (fromIndex: number, targetPositionOneBased: number) => {
    const clamped = Math.min(Math.max(1, targetPositionOneBased), questions.length);
    const targetIndex = clamped - 1;
    if (targetIndex === fromIndex) return;
    const reordered = [...questions];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(targetIndex, 0, moved);
    await fetch("/api/admin/categories/reorder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderedIds: reordered.map((q) => q.id) }),
    });
    await onRefresh();
  };

  const handleDeleteQuestion = async (id: string) => {
    await fetch(`/api/admin/categories/${id}`, { method: "DELETE" });
    await onRefresh();
  };

  const handleAddOption = async (questionId: string) => {
    const label = newOptionLabels[questionId]?.trim();
    if (!label) return;
    await fetch("/api/admin/nominees", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question_id: questionId, label }),
    });
    setNewOptionLabels((prev) => ({ ...prev, [questionId]: "" }));
    await onRefresh();
  };

  const handleDeleteOption = async (optionId: string) => {
    await fetch(`/api/admin/nominees/${optionId}`, { method: "DELETE" });
    await onRefresh();
  };

  return (
    <div className="space-y-4">
      {/* Top Publish & Preview Bar */}
      <Card className="bg-card border-border p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-border bg-background p-1 text-xs">
              {(
                [
                  { id: "split", label: "Split View" },
                  { id: "editor", label: "Editor" },
                  { id: "preview", label: "Preview" },
                ] as const
              ).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setViewMode(v.id)}
                  className={`rounded-full px-4 py-2 font-medium transition ${
                    viewMode === v.id
                      ? "bg-secondary text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>

            <Select
              size="sm"
              value={poll.identity_mode}
              onValueChange={(val) =>
                handlePatchPoll({ identity_mode: val as IdentityMode })
              }
              className="w-56"
              options={[
                { value: "full_anonymous", label: "Public · Anyone with link" },
                { value: "identified_pin", label: "Roster + PIN (Tracked)" },
                { value: "hybrid_unlinked", label: "Roster + PIN (Secret Ballot)" },
              ]}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={participantsCount === 0 || syncingId === "all"}
              onClick={() => handleSyncRespondents()}
              title="Populate all choice questions with your respondent roster"
            >
              {syncingId === "all"
                ? "Syncing..."
                : `Use Respondents (${participantsCount})`}
            </Button>

            {uniqueOptionLabels.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={Boolean(removingOption)}
                onClick={() => setRemovePaletteOpen(true)}
                title="Remove a respondent or option from every question at once"
              >
                <AppIcon icon={Delete02Icon} size={13} />
                {removingOption ? `Removing ${removingOption}...` : "Remove from All"}
              </Button>
            )}

            <Button type="button" variant="outline" size="sm" onClick={handleCopyPublicUrl}>
              <AppIcon icon={copiedLink ? Tick02Icon : Copy01Icon} size={14} />
              {copiedLink ? "Copied Link" : "Copy Link"}
            </Button>
          </div>
        </div>
      </Card>

      {/* Split Workspace */}
      <div
        className={`grid gap-6 ${
          viewMode === "split" ? "lg:grid-cols-12" : "grid-cols-1"
        }`}
      >
        {/* LEFT PANE: FORM EDITOR */}
        {viewMode !== "preview" && (
          <div
            className={`${
              viewMode === "split" ? "lg:col-span-7" : "mx-auto w-full max-w-3xl"
            } space-y-4`}
          >
            <Card className="bg-card border-border border-t-4 border-t-white">
              <CardContent className="p-5 space-y-3">
                <Input
                  type="text"
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onBlur={() => {
                    if (titleDraft.trim() && titleDraft !== poll.title) {
                      handlePatchPoll({ title: titleDraft.trim() });
                    }
                  }}
                  className="font-display text-lg font-bold"
                  placeholder="Form Title"
                />
                <Input
                  type="text"
                  value={descDraft}
                  onChange={(e) => setDescDraft(e.target.value)}
                  onBlur={() => {
                    if (descDraft !== poll.description) {
                      handlePatchPoll({ description: descDraft });
                    }
                  }}
                  className="text-sm text-muted-foreground"
                  placeholder="Form description..."
                />
              </CardContent>
            </Card>

            <AnimatePresence initial={false}>
              {questions.map((q, idx) => {
                const isFocused = activeQuestionId === q.id;
                const draft = qDrafts[q.id] ?? { title: q.title, description: q.description };
                const hasOptions =
                  q.question_type === "single_choice" || q.question_type === "multiple_choice";

                return (
                  <motion.div
                    key={q.id}
                    layout
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ type: "spring", stiffness: 360, damping: 30 }}
                  >
                    <Card
                      onClick={() => setActiveQuestionId(q.id)}
                      className={`bg-card transition ${
                        isFocused
                          ? "border-primary/30 ring-1 ring-white/10"
                          : "border-border hover:border-primary/20"
                      }`}
                    >
                      <CardContent className="p-5 space-y-4">
                        <div className="flex flex-wrap items-start gap-3">
                          <div
                            onClick={(e) => e.stopPropagation()}
                            title="Jump to position"
                            className="mt-0.5"
                          >
                            <Select
                              size="sm"
                              value={String(idx + 1)}
                              onValueChange={(val) =>
                                handleMoveToPosition(idx, Number(val))
                              }
                              options={questions.map((_, posIdx) => ({
                                value: String(posIdx + 1),
                                label: `Q${posIdx + 1}`,
                              }))}
                              className="min-w-[68px] font-mono text-[11px]"
                            />
                          </div>

                          <div className="flex-1 min-w-[200px] space-y-2">
                            <Input
                              type="text"
                              value={draft.title}
                              onChange={(e) => {
                                dirtyQIdsRef.current.add(q.id);
                                setQDrafts((prev) => ({
                                  ...prev,
                                  [q.id]: { ...draft, title: e.target.value },
                                }));
                              }}
                              onBlur={() => {
                                if (draft.title.trim() && draft.title !== q.title) {
                                  handleSaveQuestion(q.id, { title: draft.title.trim() });
                                } else {
                                  dirtyQIdsRef.current.delete(q.id);
                                }
                              }}
                              placeholder="Question title"
                              className="font-semibold"
                            />
                            <Input
                              type="text"
                              value={draft.description}
                              onChange={(e) => {
                                dirtyQIdsRef.current.add(q.id);
                                setQDrafts((prev) => ({
                                  ...prev,
                                  [q.id]: { ...draft, description: e.target.value },
                                }));
                              }}
                              onBlur={() => {
                                if (draft.description !== q.description) {
                                  handleSaveQuestion(q.id, { description: draft.description });
                                } else {
                                  dirtyQIdsRef.current.delete(q.id);
                                }
                              }}
                              placeholder="Add helper text or description..."
                              className="h-9 text-xs text-muted-foreground"
                            />
                          </div>

                          <Select
                            size="sm"
                            value={q.question_type}
                            onValueChange={(val) =>
                              handleSaveQuestion(q.id, {
                                question_type: val as QuestionType,
                              })
                            }
                            className="w-40"
                            options={QUESTION_TYPES.map((qt) => ({
                              value: qt.type,
                              label: qt.label,
                            }))}
                          />
                        </div>

                        {hasOptions && (
                          <div className="space-y-3 pl-9">
                            {q.options.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {q.options.map((opt) => (
                                  <Badge
                                    key={opt.id}
                                    variant="secondary"
                                    className="gap-1.5 pl-2.5 pr-1.5 py-1 text-xs font-normal"
                                  >
                                    <span>{opt.label}</span>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteOption(opt.id)}
                                      className="inline-flex h-4 w-4 items-center justify-center rounded-full text-muted-foreground transition hover:bg-background/60 hover:text-foreground"
                                      title={`Remove ${opt.label}`}
                                    >
                                      ×
                                    </button>
                                  </Badge>
                                ))}
                              </div>
                            )}

                            {q.question_type === "multiple_choice" && (() => {
                              const maxAvailable = Math.max(1, q.options.length);
                              const isPick2 = q.min_selections === 2 && q.max_selections === 2 && !customRuleIds[q.id];
                              const isPick3 = q.min_selections === 3 && q.max_selections === 3 && !customRuleIds[q.id];
                              const hasAnyRule = q.min_selections != null || q.max_selections != null;
                              const isCustom = customRuleIds[q.id] || (hasAnyRule && !isPick2 && !isPick3);
                              const ruleValue = isPick2
                                ? "pick_2"
                                : isPick3
                                ? "pick_3"
                                : isCustom
                                ? "custom"
                                : "any";

                              const rawMin = draft.min_selections
                                ? parseInt(draft.min_selections, 10) || 1
                                : q.min_selections ?? 1;
                              const rawMax = draft.max_selections
                                ? parseInt(draft.max_selections, 10) || maxAvailable
                                : q.max_selections ?? maxAvailable;
                              const sliderMin = Math.min(Math.max(1, rawMin), maxAvailable);
                              const sliderMax = Math.min(Math.max(sliderMin, rawMax), maxAvailable);

                              return (
                                <div className="space-y-2.5">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <Select
                                      size="sm"
                                      value={ruleValue}
                                      onValueChange={(val) => {
                                        if (val === "pick_2") {
                                          const capped = Math.min(2, maxAvailable);
                                          setCustomRuleIds((prev) => ({ ...prev, [q.id]: false }));
                                          handleSaveQuestion(q.id, {
                                            min_selections: capped,
                                            max_selections: capped,
                                            special_instruction:
                                              draft.special_instruction.trim() || `Pick ${capped} members`,
                                          });
                                        } else if (val === "pick_3") {
                                          const capped = Math.min(3, maxAvailable);
                                          setCustomRuleIds((prev) => ({ ...prev, [q.id]: false }));
                                          handleSaveQuestion(q.id, {
                                            min_selections: capped,
                                            max_selections: capped,
                                            special_instruction:
                                              draft.special_instruction.trim() || `Pick ${capped} members`,
                                          });
                                        } else if (val === "custom") {
                                          setCustomRuleIds((prev) => ({ ...prev, [q.id]: true }));
                                        } else {
                                          setCustomRuleIds((prev) => ({ ...prev, [q.id]: false }));
                                          handleSaveQuestion(q.id, {
                                            min_selections: null,
                                            max_selections: null,
                                          });
                                        }
                                      }}
                                      className="w-44"
                                      options={[
                                        { value: "any", label: "Rule: Any number" },
                                        { value: "pick_2", label: "Pick 2 (Duo / Couple)" },
                                        { value: "pick_3", label: "Pick 3" },
                                        { value: "custom", label: "Custom range" },
                                      ]}
                                    />
                                    <Input
                                      type="text"
                                      value={draft.special_instruction ?? ""}
                                      onChange={(e) => {
                                        dirtyQIdsRef.current.add(q.id);
                                        setQDrafts((prev) => ({
                                          ...prev,
                                          [q.id]: { ...draft, special_instruction: e.target.value },
                                        }));
                                      }}
                                      onBlur={() => {
                                        const nextVal = (draft.special_instruction ?? "").trim() || null;
                                        if (nextVal !== (q.special_instruction ?? null)) {
                                          handleSaveQuestion(q.id, { special_instruction: nextVal });
                                        } else {
                                          dirtyQIdsRef.current.delete(q.id);
                                        }
                                      }}
                                      placeholder="Special instruction (e.g. Pick up to 4)..."
                                      className="h-8 flex-1 min-w-[200px] bg-background text-xs"
                                    />
                                  </div>

                                  {isCustom && (
                                    <div className="flex flex-col gap-2 rounded-2xl border border-border bg-background/60 px-3.5 py-2.5">
                                      <div className="flex items-center justify-between text-xs">
                                        <span className="text-muted-foreground">
                                          Selection range (max {maxAvailable} available)
                                        </span>
                                        <Badge variant="secondary" className="font-mono text-[11px]">
                                          {sliderMin === sliderMax
                                            ? `Pick exactly ${sliderMin}`
                                            : `Pick ${sliderMin} – ${sliderMax}`}
                                        </Badge>
                                      </div>
                                      <Slider
                                        min={1}
                                        max={maxAvailable}
                                        step={1}
                                        disabled={maxAvailable <= 1}
                                        value={[sliderMin, sliderMax]}
                                        onValueChange={([nextMin, nextMax]) => {
                                          setQDrafts((prev) => ({
                                            ...prev,
                                            [q.id]: {
                                              ...draft,
                                              min_selections: String(nextMin),
                                              max_selections: String(nextMax),
                                            },
                                          }));
                                        }}
                                        onValueCommit={([nextMin, nextMax]) => {
                                          handleSaveQuestion(q.id, {
                                            min_selections: nextMin,
                                            max_selections: nextMax,
                                          });
                                        }}
                                      />
                                    </div>
                                  )}
                                </div>
                              );
                            })()}

                            <div className="flex gap-2 pt-1">
                              <Input
                                value={newOptionLabels[q.id] ?? ""}
                                onChange={(e) =>
                                  setNewOptionLabels((prev) => ({
                                    ...prev,
                                    [q.id]: e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    handleAddOption(q.id);
                                  }
                                }}
                                placeholder="Add option (press Enter)..."
                                className="h-8 bg-background text-xs"
                              />
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => handleAddOption(q.id)}
                              >
                                Add
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={participantsCount === 0 || syncingId === q.id}
                                onClick={() => handleSyncRespondents(q.id)}
                                title="Fill options from respondent list"
                              >
                                {syncingId === q.id ? "Adding..." : "+ Respondents"}
                              </Button>
                            </div>
                          </div>
                        )}

                        {q.question_type === "short_text" && (
                          <div className="pl-9">
                            <div className="rounded-full border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
                              Short answer text input
                            </div>
                          </div>
                        )}
                        {q.question_type === "long_text" && (
                          <div className="pl-9">
                            <div className="rounded-2xl border border-dashed border-border px-3 py-4 text-xs text-muted-foreground">
                              Long answer paragraph field
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                            <input
                              type="checkbox"
                              checked={q.required}
                              onChange={(e) =>
                                handleSaveQuestion(q.id, { required: e.target.checked })
                              }
                              className="h-3.5 w-3.5 rounded border-primary/20 bg-transparent"
                            />
                            Required
                          </label>

                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              disabled={idx === 0}
                              onClick={() => handleReorder(idx, -1)}
                              title="Move up"
                            >
                              <AppIcon icon={ArrowUp01Icon} size={14} />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              disabled={idx === questions.length - 1}
                              onClick={() => handleReorder(idx, 1)}
                              title="Move down"
                            >
                              <AppIcon icon={ArrowDown01Icon} size={14} />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => handleDuplicateQuestion(q)}
                              title="Duplicate question"
                            >
                              <AppIcon icon={Copy02Icon} size={14} />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-foreground"
                              onClick={() => handleDeleteQuestion(q.id)}
                              title="Delete question"
                            >
                              <AppIcon icon={Delete02Icon} size={14} />
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </motion.div>
                );
              })}
            </AnimatePresence>

            {/* Quick-Add Question Palette */}
            <Card className="bg-card border-dashed border-border p-4">
              <p className="mb-3 text-xs font-medium text-muted-foreground">Add a question</p>
              <div className="flex flex-wrap gap-2">
                {QUESTION_TYPES.map((qt) => (
                  <Button
                    key={qt.type}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleQuickAddQuestion(qt.type)}
                    className="gap-1.5 text-xs"
                  >
                    <AppIcon icon={PlusSignIcon} size={12} />
                    <AppIcon icon={qt.icon} size={14} className="text-muted-foreground" />
                    {qt.label}
                  </Button>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    handleQuickAddQuestion("multiple_choice", {
                      title: "Best Duo / Couple",
                      description: "Pick two members who make the best pair.",
                      min_selections: 2,
                      max_selections: 2,
                      special_instruction: "Pick 2 members",
                    })
                  }
                  className="gap-1.5 text-xs"
                >
                  <AppIcon icon={PlusSignIcon} size={12} />
                  <AppIcon icon={CheckListIcon} size={14} className="text-muted-foreground" />
                  Pair / Duo (Pick 2)
                </Button>
              </div>
            </Card>
          </div>
        )}

        {/* RIGHT PANE: LIVE PREVIEW */}
        {viewMode !== "editor" && (
          <div className={`${viewMode === "split" ? "lg:col-span-5" : "mx-auto w-full max-w-2xl"}`}>
            <Card className="sticky top-4 bg-card border-border overflow-hidden">
              <CardHeader className="flex flex-row items-center justify-between border-b border-border py-3 px-4 space-y-0">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-white/40" />
                  <span className="text-xs font-medium text-foreground">Live Preview</span>
                </div>
                <div className="inline-flex rounded-full border border-border bg-background p-0.5">
                  <button
                    type="button"
                    onClick={() => setPreviewDevice("mobile")}
                    className={`rounded p-1 ${
                      previewDevice === "mobile" ? "bg-background text-foreground" : "text-muted-foreground"
                    }`}
                    title="Mobile view"
                  >
                    <AppIcon icon={SmartPhone01Icon} size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDevice("desktop")}
                    className={`rounded p-1 ${
                      previewDevice === "desktop" ? "bg-background text-foreground" : "text-muted-foreground"
                    }`}
                    title="Desktop view"
                  >
                    <AppIcon icon={ComputerIcon} size={14} />
                  </button>
                </div>
              </CardHeader>

              <CardContent className="bg-background p-4 max-h-[75vh] overflow-y-auto">
                <motion.div
                  layout
                  className={`mx-auto space-y-4 transition-all ${
                    previewDevice === "mobile" ? "max-w-[340px]" : "w-full"
                  }`}
                >
                  <div className="rounded-xl border border-border bg-card p-5 space-y-2">
                    <div className="flex items-center justify-between">
                      <Badge variant="secondary" className="text-[10px]">
                        {poll.status === "open" ? "Public" : "Closed"}
                      </Badge>
                      <span className="text-[10px] text-muted-foreground">
                        {poll.identity_mode === "full_anonymous" ? "Anonymous" : "Verified"}
                      </span>
                    </div>
                    <h3 className="font-display text-xl font-bold text-foreground">
                      {titleDraft || poll.title}
                    </h3>
                    <p className="text-xs text-muted-foreground">{descDraft || poll.description}</p>
                  </div>

                  {questions.map((q, idx) => {
                    const draft = qDrafts[q.id] ?? { title: q.title, description: q.description };
                    return (
                      <div
                        key={q.id}
                        className="rounded-xl border border-border bg-card p-4 space-y-3"
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-mono text-muted-foreground">
                              Q{idx + 1}
                            </span>
                            {q.required && (
                              <span className="text-[10px] text-muted-foreground">Required</span>
                            )}
                          </div>
                          <p className="mt-1 text-sm font-semibold text-foreground">
                            {draft.title || q.title}
                          </p>
                          {(draft.description || q.description) && (
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {draft.description || q.description}
                            </p>
                          )}
                          {(qDrafts[q.id]?.special_instruction || q.special_instruction) && (
                            <Badge variant="secondary" className="mt-1.5 text-[10px]">
                              {qDrafts[q.id]?.special_instruction || q.special_instruction}
                            </Badge>
                          )}
                        </div>

                        {q.question_type === "single_choice" && (
                          <div
                            className={
                              previewDevice === "desktop"
                                ? viewMode === "preview"
                                  ? "grid grid-cols-2 gap-1.5 sm:grid-cols-3"
                                  : "grid grid-cols-2 gap-1.5"
                                : "space-y-1.5"
                            }
                          >
                            {q.options.map((opt) => {
                              const picked = previewAnswers[q.id] === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() =>
                                    setPreviewAnswers((p) => ({ ...p, [q.id]: opt.id }))
                                  }
                                  className={`flex w-full items-center justify-between rounded-full border px-3 py-2 text-left text-xs transition ${
                                    picked
                                      ? "border-primary bg-primary/10 text-foreground"
                                      : "border-border bg-background text-foreground"
                                  }`}
                                >
                                  <span>{opt.label}</span>
                                  {picked && <AppIcon icon={Tick02Icon} size={14} />}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {q.question_type === "multiple_choice" && (
                          <div
                            className={
                              previewDevice === "desktop"
                                ? viewMode === "preview"
                                  ? "grid grid-cols-2 gap-1.5 sm:grid-cols-3"
                                  : "grid grid-cols-2 gap-1.5"
                                : "space-y-1.5"
                            }
                          >
                            {q.options.map((opt) => {
                              const arr = Array.isArray(previewAnswers[q.id])
                                ? (previewAnswers[q.id] as string[])
                                : [];
                              const picked = arr.includes(opt.id);
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => {
                                    const next = picked
                                      ? arr.filter((x) => x !== opt.id)
                                      : [...arr, opt.id];
                                    setPreviewAnswers((p) => ({ ...p, [q.id]: next }));
                                  }}
                                  className={`flex w-full items-center justify-between rounded-full border px-3 py-2 text-left text-xs transition ${
                                    picked
                                      ? "border-primary bg-primary/10 text-foreground"
                                      : "border-border bg-background text-foreground"
                                  }`}
                                >
                                  <span>{opt.label}</span>
                                  {picked && <AppIcon icon={Tick02Icon} size={14} />}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {q.question_type === "rating" && (
                          <div className="grid grid-cols-5 gap-1.5">
                            {[1, 2, 3, 4, 5].map((n) => {
                              const picked = previewAnswers[q.id] === n;
                              return (
                                <button
                                  key={n}
                                  type="button"
                                  onClick={() =>
                                    setPreviewAnswers((p) => ({ ...p, [q.id]: n }))
                                  }
                                  className={`rounded-full border py-2 text-xs font-mono ${
                                    picked
                                      ? "border-primary bg-white text-primary-foreground font-bold"
                                      : "border-border bg-background text-muted-foreground"
                                  }`}
                                >
                                  {n}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {q.question_type === "yes_no" && (
                          <div className="grid grid-cols-2 gap-2">
                            {["Yes", "No"].map((val) => {
                              const picked = previewAnswers[q.id] === val;
                              return (
                                <button
                                  key={val}
                                  type="button"
                                  onClick={() =>
                                    setPreviewAnswers((p) => ({ ...p, [q.id]: val }))
                                  }
                                  className={`rounded-full border py-2 text-xs font-medium ${
                                    picked
                                      ? "border-primary bg-white text-primary-foreground"
                                      : "border-border bg-background text-foreground"
                                  }`}
                                >
                                  {val}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {q.question_type === "short_text" && (
                          <Input
                            placeholder="Short answer..."
                            className="h-8 bg-background text-xs"
                          />
                        )}

                        {q.question_type === "long_text" && (
                          <Textarea
                            rows={2}
                            placeholder="Write your response..."
                            className="text-xs"
                          />
                        )}
                      </div>
                    );
                  })}
                </motion.div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      <CommandPalette
        open={removePaletteOpen}
        onOpenChange={setRemovePaletteOpen}
        items={uniqueOptionLabels.map(
          (label): CommandItem => ({
            id: `remove-${label}`,
            group: "Remove from all questions",
            label: `Remove ${label}`,
            hint: "All questions",
            onSelect: () => handleRemoveOptionFromAll(label),
          })
        )}
      />
    </div>
  );
}
