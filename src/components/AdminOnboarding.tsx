"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Award01Icon,
  Logout01Icon,
  PlusSignIcon,
  Tick02Icon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons";
import { AppIcon } from "@/components/AppIcon";
import { ThemeToggle } from "@/components/ThemeToggle";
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
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { IdentityMode, QuestionType } from "@/lib/types";

interface AdminOnboardingProps {
  userName?: string | null;
  onLogout: () => void;
  onCreated: (pollId: string) => Promise<void>;
}

interface DraftQuestion {
  title: string;
  question_type: QuestionType;
  min_selections: number | null;
  max_selections: number | null;
  special_instruction: string;
  useRespondents: boolean;
}

export function AdminOnboarding({
  userName,
  onLogout,
  onCreated,
}: AdminOnboardingProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: Project
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [identityMode, setIdentityMode] = useState<IdentityMode>("identified_pin");

  // Step 2: Respondents
  const [singleName, setSingleName] = useState("");
  const [bulkText, setBulkText] = useState("");
  const [respondents, setRespondents] = useState<string[]>([]);

  // Step 3: Starter Questions & Rules
  const [qTitle, setQTitle] = useState("");
  const [qType, setQType] = useState<QuestionType>("single_choice");
  const [qRule, setQRule] = useState<"any" | "pick_2" | "pick_3">("any");
  const [qInstruction, setQInstruction] = useState("");
  const [useRespondents, setUseRespondents] = useState(true);
  const [starterQuestions, setStarterQuestions] = useState<DraftQuestion[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addRespondentName = () => {
    const trimmed = singleName.trim();
    if (!trimmed) return;
    if (!respondents.some((r) => r.toLowerCase() === trimmed.toLowerCase())) {
      setRespondents((prev) => [...prev, trimmed]);
    }
    setSingleName("");
  };

  const addBulkRespondents = () => {
    const lines = bulkText
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    setRespondents((prev) => {
      const seen = new Set(prev.map((r) => r.toLowerCase()));
      const next = [...prev];
      for (const name of lines) {
        if (!seen.has(name.toLowerCase())) {
          seen.add(name.toLowerCase());
          next.push(name);
        }
      }
      return next;
    });
    setBulkText("");
  };

  const buildCurrentQuestion = (): DraftQuestion | null => {
    const trimmed = qTitle.trim();
    if (!trimmed) return null;
    const min =
      qType === "multiple_choice" && qRule === "pick_2"
        ? 2
        : qType === "multiple_choice" && qRule === "pick_3"
        ? 3
        : null;
    return {
      title: trimmed,
      question_type: qType,
      min_selections: min,
      max_selections: min,
      special_instruction: qInstruction.trim(),
      useRespondents,
    };
  };

  const handleAddAnotherQuestion = () => {
    const built = buildCurrentQuestion();
    if (!built) return;
    setStarterQuestions((prev) => [...prev, built]);
    setQTitle("");
    setQRule("any");
    setQInstruction("");
  };

  const handleFinish = async () => {
    if (!title.trim()) {
      setStep(1);
      setError("Please enter a project title.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const pollRes = await fetch("/api/admin/polls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          identity_mode: identityMode,
        }),
      });
      const pollData = await pollRes.json();
      if (!pollRes.ok || !pollData.poll?.id) {
        setError(pollData?.error || "Could not create project.");
        return;
      }

      const pollId = pollData.poll.id as string;

      if (respondents.length > 0) {
        await fetch("/api/admin/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pollId,
            type: "respondents",
            rawText: respondents.join("\n"),
          }),
        });
      }

      const currentQ = buildCurrentQuestion();
      const allQuestions = currentQ ? [...starterQuestions, currentQ] : starterQuestions;

      let shouldSyncRespondents = false;
      for (const q of allQuestions) {
        await fetch("/api/admin/categories", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            poll_id: pollId,
            title: q.title,
            description: "",
            question_type: q.question_type,
            required: true,
            min_selections: q.min_selections,
            max_selections: q.max_selections,
            special_instruction: q.special_instruction || null,
          }),
        });
        if (
          q.useRespondents &&
          (q.question_type === "single_choice" || q.question_type === "multiple_choice")
        ) {
          shouldSyncRespondents = true;
        }
      }

      if (shouldSyncRespondents && respondents.length > 0) {
        await fetch(`/api/admin/polls/${pollId}/sync-respondents`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
      }

      await onCreated(pollId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card">
              <AppIcon icon={Award01Icon} size={15} />
            </div>
            <span className="font-display text-sm font-bold tracking-tight">Forma Studio</span>
            {userName && (
              <Badge variant="secondary" className="hidden sm:inline-flex text-[11px]">
                {userName}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button type="button" variant="ghost" size="sm" onClick={onLogout}>
              <AppIcon icon={Logout01Icon} size={14} />
              Sign Out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 py-10">
        <div className="mb-6 space-y-2">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Step {step} of 3</span>
            <span>
              {step === 1
                ? "Project & Rules"
                : step === 2
                ? "Respondents"
                : "Questions"}
            </span>
          </div>
          <Progress value={(step / 3) * 100} className="h-1.5" />
        </div>

        <AnimatePresence mode="wait">
          {step === 1 && (
            <motion.div
              key="step-1"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ type: "spring", stiffness: 360, damping: 28 }}
            >
              <Card className="bg-card border-border">
                <CardHeader>
                  <CardTitle className="font-display text-2xl">Create your first project</CardTitle>
                  <CardDescription>
                    Set your title, description, and how respondents verify their identity.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground">
                      Project Title
                    </label>
                    <Input
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Faith Found 2026"
                      autoFocus
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground">
                      Description (optional)
                    </label>
                    <Input
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="e.g. Annual awards & recognition"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground">
                      Identity &amp; Privacy Rule
                    </label>
                    <Select
                      value={identityMode}
                      onValueChange={(v) => setIdentityMode(v as IdentityMode)}
                      options={[
                        { value: "identified_pin", label: "Verified Roster + PIN (Identified)" },
                        { value: "hybrid_unlinked", label: "Roster + PIN (Secret Ballot)" },
                        { value: "full_anonymous", label: "Fully Anonymous (No PIN)" },
                      ]}
                    />
                  </div>
                  {error && <p className="text-xs text-destructive">{error}</p>}
                  <div className="flex justify-end pt-2">
                    <Button
                      type="button"
                      onClick={() => {
                        if (!title.trim()) {
                          setError("Please enter a project title.");
                          return;
                        }
                        setError(null);
                        setStep(identityMode === "full_anonymous" ? 3 : 2);
                      }}
                    >
                      Continue
                      <AppIcon icon={ArrowRight01Icon} size={15} />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div
              key="step-2"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ type: "spring", stiffness: 360, damping: 28 }}
            >
              <Card className="bg-card border-border">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="font-display text-2xl">Add respondents</CardTitle>
                    <Badge variant="secondary" className="gap-1.5">
                      <AppIcon icon={UserGroupIcon} size={12} />
                      {respondents.length}
                    </Badge>
                  </div>
                  <CardDescription>
                    Add members one by one or paste a list. Each gets a unique invite link &amp; PIN.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex gap-2">
                    <Input
                      value={singleName}
                      onChange={(e) => setSingleName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addRespondentName();
                        }
                      }}
                      placeholder="Type a name and press Enter..."
                      autoFocus
                    />
                    <Button type="button" variant="outline" onClick={addRespondentName}>
                      <AppIcon icon={PlusSignIcon} size={14} /> Add
                    </Button>
                  </div>

                  <div className="space-y-2">
                    <Textarea
                      rows={3}
                      value={bulkText}
                      onChange={(e) => setBulkText(e.target.value)}
                      placeholder="Or paste multiple names (one per line or comma-separated)..."
                      className="text-xs"
                    />
                    {bulkText.trim() && (
                      <Button type="button" variant="secondary" size="sm" onClick={addBulkRespondents}>
                        Add List
                      </Button>
                    )}
                  </div>

                  {respondents.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {respondents.map((name) => (
                        <Badge
                          key={name}
                          variant="secondary"
                          className="gap-1.5 pl-2.5 pr-1.5 py-1 text-xs font-normal"
                        >
                          <span>{name}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setRespondents((prev) => prev.filter((r) => r !== name))
                            }
                            className="inline-flex h-4 w-4 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
                          >
                            ×
                          </button>
                        </Badge>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2">
                    <Button type="button" variant="outline" onClick={() => setStep(1)}>
                      <AppIcon icon={ArrowLeft01Icon} size={14} /> Back
                    </Button>
                    <Button type="button" onClick={() => setStep(3)}>
                      {respondents.length === 0 ? "Skip for now" : "Continue"}
                      <AppIcon icon={ArrowRight01Icon} size={15} />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          )}

          {step === 3 && (
            <motion.div
              key="step-3"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ type: "spring", stiffness: 360, damping: 28 }}
            >
              <Card className="bg-card border-border">
                <CardHeader>
                  <CardTitle className="font-display text-2xl">Add your first question</CardTitle>
                  <CardDescription>
                    Create a starter question and selection rules — you can add more anytime.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {starterQuestions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {starterQuestions.map((sq, idx) => (
                        <Badge key={idx} variant="secondary" className="gap-1.5 py-1 text-xs">
                          <AppIcon icon={Tick02Icon} size={11} />
                          {sq.title}
                        </Badge>
                      ))}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground">
                      Question Title
                    </label>
                    <Input
                      value={qTitle}
                      onChange={(e) => setQTitle(e.target.value)}
                      placeholder="e.g. Prayer Warrior"
                      autoFocus
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">Type</label>
                      <Select
                        value={qType}
                        onValueChange={(v) => setQType(v as QuestionType)}
                        options={[
                          { value: "single_choice", label: "Single Choice" },
                          { value: "multiple_choice", label: "Checkboxes (Multi)" },
                          { value: "short_text", label: "Short Text" },
                          { value: "long_text", label: "Long Text" },
                          { value: "rating", label: "Rating (1-5)" },
                          { value: "yes_no", label: "Yes / No" },
                        ]}
                      />
                    </div>

                    {qType === "multiple_choice" && (
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground">
                          Selection Rule
                        </label>
                        <Select
                          value={qRule}
                          onValueChange={(v) => setQRule(v as "any" | "pick_2" | "pick_3")}
                          options={[
                            { value: "any", label: "Any number" },
                            { value: "pick_2", label: "Pick 2 (Duo / Couple)" },
                            { value: "pick_3", label: "Pick 3" },
                          ]}
                        />
                      </div>
                    )}
                  </div>

                  {qType === "multiple_choice" && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">
                        Special Instruction (optional)
                      </label>
                      <Input
                        value={qInstruction}
                        onChange={(e) => setQInstruction(e.target.value)}
                        placeholder="e.g. Pick 2 members"
                      />
                    </div>
                  )}

                  {respondents.length > 0 &&
                    (qType === "single_choice" || qType === "multiple_choice") && (
                      <button
                        type="button"
                        onClick={() => setUseRespondents((v) => !v)}
                        className="flex w-full items-center justify-between rounded-2xl border border-border bg-background px-4 py-3 text-xs transition hover:bg-accent/50"
                      >
                        <span>Use added respondents ({respondents.length}) as choices</span>
                        <span
                          className={`inline-flex h-5 w-9 items-center rounded-full border transition-colors ${
                            useRespondents
                              ? "border-primary bg-primary"
                              : "border-border bg-secondary"
                          }`}
                        >
                          <span
                            className={`inline-block h-3.5 w-3.5 transform rounded-full transition-transform ${
                              useRespondents
                                ? "translate-x-4.5 bg-primary-foreground"
                                : "translate-x-0.5 bg-muted-foreground"
                            }`}
                          />
                        </span>
                      </button>
                    )}

                  {qTitle.trim() && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleAddAnotherQuestion}
                    >
                      <AppIcon icon={PlusSignIcon} size={13} />
                      Add &amp; Create Another
                    </Button>
                  )}

                  {error && <p className="text-xs text-destructive">{error}</p>}

                  <div className="flex items-center justify-between pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setStep(identityMode === "full_anonymous" ? 1 : 2)}
                    >
                      <AppIcon icon={ArrowLeft01Icon} size={14} /> Back
                    </Button>
                    <Button type="button" onClick={handleFinish} disabled={submitting}>
                      {submitting ? "Creating..." : "Launch Project"}
                      <AppIcon icon={ArrowRight01Icon} size={15} />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
