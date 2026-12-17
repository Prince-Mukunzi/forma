"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import confetti from "canvas-confetti";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Heart,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Volume2,
  VolumeX,
  Trophy,
} from "lucide-react";
import { AvatarBadge } from "./AvatarBadge";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { Input } from "./ui/input";
import { Progress } from "./ui/progress";
import { Textarea } from "./ui/textarea";
import { ThemeToggle } from "./ThemeToggle";
import { soundEngine } from "@/lib/sound";
import type {
  ParticipantPublic,
  Poll,
  PollQuestion,
  SubmissionAnswerInput,
} from "@/lib/types";

type Stage = "welcome" | "identity" | "form" | "review" | "completed";

interface VotingExperienceProps {
  initialPollSlug?: string | null;
  initialInviteCode?: string | null;
  previewMode?: boolean;
}

function isQuestionAnswered(q: PollQuestion, ans?: SubmissionAnswerInput): boolean {
  if (!ans) return false;
  switch (q.question_type) {
    case "single_choice":
      return Boolean(ans.option_id);
    case "multiple_choice": {
      if (!Array.isArray(ans.option_ids)) return false;
      const min = q.min_selections ?? 1;
      const max = q.max_selections;
      if (ans.option_ids.length < min) return false;
      if (max != null && ans.option_ids.length > max) return false;
      return true;
    }
    case "rating":
      return typeof ans.rating_value === "number" && ans.rating_value >= 1;
    case "yes_no":
      return ans.text_value === "Yes" || ans.text_value === "No";
    case "short_text":
    case "long_text":
      return Boolean(ans.text_value && ans.text_value.trim().length > 0);
  }
}

export function VotingExperience({
  initialPollSlug = null,
  initialInviteCode = null,
  previewMode = false,
}: VotingExperienceProps) {
  const [loading, setLoading] = useState(true);
  const [stage, setStage] = useState<Stage>("welcome");
  const [muted, setMuted] = useState(false);

  const [poll, setPoll] = useState<Poll | null>(null);
  const [participants, setParticipants] = useState<ParticipantPublic[]>([]);
  const [questions, setQuestions] = useState<PollQuestion[]>([]);
  const [currentParticipant, setCurrentParticipant] = useState<ParticipantPublic | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedParticipantId, setSelectedParticipantId] = useState<string | null>(null);
  const [inviteLocked, setInviteLocked] = useState(Boolean(initialInviteCode));
  const [pin, setPin] = useState("");
  const [authMethod, setAuthMethod] = useState<"pin" | "email">("pin");
  const [verifyEmail, setVerifyEmail] = useState("");
  const [sendingEmailCode, setSendingEmailCode] = useState(false);
  const [emailCodeSentMsg, setEmailCodeSentMsg] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [currentIdx, setCurrentIdx] = useState(0);
  const [direction, setDirection] = useState(1);
  const [optionSearchOpen, setOptionSearchOpen] = useState(false);
  const [optionSearchQuery, setOptionSearchQuery] = useState("");
  const [answers, setAnswers] = useState<Record<string, SubmissionAnswerInput>>({});
  const [submitLoading, setSubmitLoading] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);

  const loadState = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (initialPollSlug) params.set("poll", initialPollSlug);
      if (initialInviteCode) params.set("code", initialInviteCode);
      const qs = params.toString();
      const url = qs ? `/api/vote/state?${qs}` : "/api/vote/state";

      const res = await fetch(url, { cache: "no-store" });
      const data = await res.json();
      setPoll(data.poll);
      setParticipants(data.participants || []);
      setQuestions(data.questions || []);

      if (previewMode) {
        setStage(data.questions?.length ? "form" : "welcome");
        setLoading(false);
        return;
      }

      if (data.poll?.identity_mode !== "full_anonymous") {
        if (data.currentParticipant) {
          setCurrentParticipant(data.currentParticipant);
          if (data.currentParticipant.voting_status === "completed") {
            setStage("completed");
          } else {
            const draft = (data.draftAnswers || {}) as Record<string, SubmissionAnswerInput>;
            const qs = (data.questions || []) as PollQuestion[];
            setAnswers(draft);
            const serverIdx = typeof data.currentQuestionIndex === "number" ? data.currentQuestionIndex : 0;
            let resumeIdx = serverIdx;
            if (resumeIdx <= 0 && qs.length > 0 && Object.keys(draft).length > 0) {
              const firstUnanswered = qs.findIndex((q) => !isQuestionAnswered(q, draft[q.id]));
              resumeIdx = firstUnanswered === -1 ? qs.length - 1 : firstUnanswered;
            }
            setCurrentIdx(Math.min(Math.max(0, resumeIdx), Math.max(0, qs.length - 1)));
            setStage("form");
          }
        } else if (data.preselectedParticipant) {
          setSelectedParticipantId(data.preselectedParticipant.id);
          setInviteLocked(true);
          setStage("identity");
        }
      } else if (data.poll && typeof window !== "undefined") {
        try {
          const raw = localStorage.getItem(`ff_progress_${data.poll.id}_anon`);
          if (raw) {
            const parsed = JSON.parse(raw) as {
              answers?: Record<string, SubmissionAnswerInput>;
              currentIdx?: number;
            };
            const qs = (data.questions || []) as PollQuestion[];
            if (parsed.answers) setAnswers(parsed.answers);
            if (typeof parsed.currentIdx === "number" && qs.length > 0) {
              setCurrentIdx(Math.min(Math.max(0, parsed.currentIdx), qs.length - 1));
            }
          }
        } catch {
          // Ignore malformed localStorage
        }
      }
    } catch {
      // Handled gracefully
    } finally {
      setLoading(false);
    }
  }, [initialPollSlug, initialInviteCode, previewMode]);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const filteredParticipants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return participants;
    return participants.filter((p) => p.name.toLowerCase().includes(q));
  }, [participants, searchQuery]);

  const selectedParticipantObj = useMemo(
    () => participants.find((p) => p.id === selectedParticipantId) ?? null,
    [participants, selectedParticipantId]
  );

  const requestFullscreenSafe = () => {
    if (typeof document !== "undefined" && !document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  };

  const handleStart = () => {
    soundEngine.playNext();
    requestFullscreenSafe();
    if (poll?.identity_mode === "full_anonymous") {
      setStage("form");
    } else {
      setStage("identity");
    }
  };

  const handleAuthenticate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedParticipantId) {
      setAuthError("Please select your name first.");
      return;
    }
    if (authMethod === "pin" && !pin.trim()) {
      setAuthError("Enter your 4-digit verification PIN.");
      return;
    }
    if (authMethod === "email" && !verifyEmail.trim()) {
      setAuthError("Enter your registered email address.");
      return;
    }

    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/vote/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          authMethod === "email"
            ? { participantId: selectedParticipantId, email: verifyEmail.trim() }
            : { participantId: selectedParticipantId, pin: pin.trim() }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "Verification failed.");
        return;
      }
      soundEngine.playNext();
      requestFullscreenSafe();
      setCurrentParticipant(data.participant);
      if (data.participant.voting_status === "completed") {
        setStage("completed");
      } else {
        const draft = (data.draftAnswers || {}) as Record<string, SubmissionAnswerInput>;
        setAnswers(draft);
        const serverIdx = typeof data.currentQuestionIndex === "number" ? data.currentQuestionIndex : 0;
        let resumeIdx = serverIdx;
        if (resumeIdx <= 0 && questions.length > 0 && Object.keys(draft).length > 0) {
          const firstUnanswered = questions.findIndex((q) => !isQuestionAnswered(q, draft[q.id]));
          resumeIdx = firstUnanswered === -1 ? questions.length - 1 : firstUnanswered;
        }
        setCurrentIdx(Math.min(Math.max(0, resumeIdx), Math.max(0, questions.length - 1)));
        setStage("form");
      }
    } catch {
      setAuthError("Network error. Please try again.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSendEmailCode = async () => {
    if (!selectedParticipantId) return;
    setSendingEmailCode(true);
    setAuthError(null);
    setEmailCodeSentMsg(null);
    try {
      const res = await fetch("/api/vote/send-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ participantId: selectedParticipantId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "Could not send verification email.");
        return;
      }
      setEmailCodeSentMsg("Verification link & PIN sent to your registered email.");
    } catch {
      setAuthError("Network error while sending email.");
    } finally {
      setSendingEmailCode(false);
    }
  };

  const persistProgress = (
    nextAnswers: Record<string, SubmissionAnswerInput>,
    nextIdx: number
  ) => {
    if (previewMode || !poll) return;
    if (typeof window !== "undefined") {
      try {
        const key =
          poll.identity_mode === "full_anonymous"
            ? `ff_progress_${poll.id}_anon`
            : `ff_progress_${poll.id}_${currentParticipant?.id ?? "voter"}`;
        localStorage.setItem(key, JSON.stringify({ answers: nextAnswers, currentIdx: nextIdx }));
      } catch {
        // Ignore storage quota errors
      }
    }
    if (poll.identity_mode !== "full_anonymous") {
      fetch("/api/vote/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draftAnswers: nextAnswers,
          currentQuestionIndex: nextIdx,
        }),
      }).catch(() => {});
    }
  };

  const updateAnswer = (questionId: string, nextAnswer: SubmissionAnswerInput) => {
    const updated = { ...answers, [questionId]: nextAnswer };
    setAnswers(updated);
    persistProgress(updated, currentIdx);
  };

  const goNextQuestion = () => {
    soundEngine.playNext();
    setDirection(1);
    setOptionSearchOpen(false);
    setOptionSearchQuery("");
    if (currentIdx < questions.length - 1) {
      const nextIdx = currentIdx + 1;
      setCurrentIdx(nextIdx);
      persistProgress(answers, nextIdx);
    } else {
      persistProgress(answers, currentIdx);
      setStage("review");
    }
  };

  const goPrevQuestion = () => {
    soundEngine.playNext();
    setDirection(-1);
    setOptionSearchOpen(false);
    setOptionSearchQuery("");
    if (currentIdx > 0) {
      const nextIdx = currentIdx - 1;
      setCurrentIdx(nextIdx);
      persistProgress(answers, nextIdx);
    }
  };

  const triggerCelebration = () => {
    soundEngine.playCelebration();
    confetti({
      particleCount: 70,
      spread: 70,
      origin: { y: 0.6 },
      colors: ["#FFFFFF", "#A1A1AA", "#52525B"],
    });
  };

  const handleSubmit = async () => {
    if (previewMode) {
      triggerCelebration();
      setSubmittedAt(new Date().toISOString());
      setStage("completed");
      return;
    }

    setSubmitLoading(true);
    setSubmitError(null);
    try {
      const payload = questions
        .map((q) => answers[q.id])
        .filter((a): a is SubmissionAnswerInput => Boolean(a));

      const res = await fetch("/api/vote/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pollId: poll?.id, answers: payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error || "Could not submit response.");
        return;
      }
      setSubmittedAt(data.submittedAt);
      if (poll && typeof window !== "undefined") {
        try {
          localStorage.removeItem(`ff_progress_${poll.id}_anon`);
          if (currentParticipant) {
            localStorage.removeItem(`ff_progress_${poll.id}_${currentParticipant.id}`);
          }
        } catch {
          // ignore
        }
      }
      setStage("completed");
      triggerCelebration();
    } catch {
      setSubmitError("Connection error. Please try again.");
    } finally {
      setSubmitLoading(false);
    }
  };

  const handleSwitchVoter = async () => {
    await fetch("/api/vote/logout", { method: "POST" });
    setCurrentParticipant(null);
    setSelectedParticipantId(null);
    setPin("");
    setAnswers({});
    setCurrentIdx(0);
    setStage(poll?.identity_mode === "full_anonymous" ? "welcome" : "identity");
  };

  if (loading) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center bg-background px-6 text-center">
        <div className="mb-3 h-5 w-5 animate-spin rounded-full border-2 border-border border-t-foreground" />
        <p className="text-xs text-muted-foreground">Loading...</p>
      </div>
    );
  }

  const activeQuestion = questions[currentIdx];
  const allRequiredAnswered =
    questions.length > 0 &&
    questions.every((q) => !q.required || isQuestionAnswered(q, answers[q.id]));

  const formatAnswerPreview = (q: PollQuestion): string => {
    const ans = answers[q.id];
    if (!ans || !isQuestionAnswered(q, ans)) return "Skipped";
    if (q.question_type === "single_choice") {
      return q.options.find((o) => o.id === ans.option_id)?.label ?? "Selected";
    }
    if (q.question_type === "multiple_choice") {
      const labels = (ans.option_ids ?? [])
        .map((id) => q.options.find((o) => o.id === id)?.label)
        .filter(Boolean);
      return labels.join(", ");
    }
    if (q.question_type === "rating") return `${ans.rating_value} / 5`;
    return ans.text_value ?? "";
  };

  return (
    <div className="flex min-h-dvh w-full flex-col bg-background text-foreground">
      {/* Top Bar */}
      <header className="border-b border-border">
        <div className="mx-auto flex h-14 max-w-xl items-center justify-between px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border bg-card">
              <Trophy className="h-3.5 w-3.5" />
            </div>
            <span className="truncate text-sm font-medium">
              {previewMode ? "Preview Mode" : poll?.title ?? "Interactive Poll"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={toggleMute}
              aria-label={muted ? "Unmute sound effects" : "Mute sound effects"}
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </Button>
            {!previewMode && (
              <Link href="/admin">
                <Button variant="outline" size="sm">
                  Admin
                </Button>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`mx-auto flex w-full flex-1 flex-col px-4 py-8 transition-all ${
          stage === "form" || stage === "review" ? "max-w-4xl" : "max-w-xl"
        }`}
      >
        <AnimatePresence mode="wait">
          {!loading && !poll && (
            <motion.section
              key="no-project"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="my-auto mx-auto w-full max-w-md"
            >
              <Card className="border-border bg-card p-8 text-center space-y-5">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-border bg-secondary">
                  <Trophy className="h-5 w-5" />
                </div>
                <div className="space-y-2">
                  <h1 className="font-display text-2xl font-bold tracking-tight">
                    No active project yet
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    Log in to the Admin Studio to create your first poll or awards form.
                  </p>
                </div>
                <Link href="/admin" className="block">
                  <Button size="lg" className="w-full">
                    Go to Admin Studio
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              </Card>
            </motion.section>
          )}

          {/* STAGE 1: REDESIGNED WELCOME PAGE */}
          {stage === "welcome" && poll && (
            <motion.section
              key="welcome"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ type: "spring", stiffness: 320, damping: 28 }}
              className="my-auto mx-auto w-full max-w-md"
            >
              <Card className="overflow-hidden border-border bg-card p-6 sm:p-8 text-center space-y-7">
                <div className="flex justify-center">
                  <div className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-3.5 py-1.5 text-xs text-muted-foreground">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        poll.status === "open" ? "bg-emerald-400 animate-pulse" : "bg-zinc-500"
                      }`}
                    />
                    <span>{poll.status === "open" ? "Voting Open" : "Voting Closed"}</span>
                  </div>
                </div>

                <div className="space-y-3">
                  <h1 className="font-display text-3xl font-bold leading-tight tracking-tight sm:text-5xl">
                    {poll.title}
                  </h1>
                  {poll.description && (
                    <p className="mx-auto max-w-sm text-sm leading-relaxed text-muted-foreground sm:text-base">
                      {poll.description}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-3 divide-x divide-border rounded-2xl border border-border bg-background py-3.5">
                  <div className="px-2">
                    <p className="font-display text-lg font-bold tabular-nums text-foreground">
                      {questions.length}
                    </p>
                    <p className="text-[11px] text-muted-foreground">Questions</p>
                  </div>
                  <div className="px-2">
                    <p className="text-sm font-semibold text-foreground leading-7">
                      {poll.identity_mode === "full_anonymous"
                        ? "Anonymous"
                        : poll.identity_mode === "hybrid_unlinked"
                        ? "Secret"
                        : "Verified"}
                    </p>
                    <p className="text-[11px] text-muted-foreground">Ballot</p>
                  </div>
                  <div className="px-2">
                    <p className="font-display text-lg font-bold tabular-nums text-foreground">
                      ~{Math.max(1, Math.ceil(questions.length * 0.4))}m
                    </p>
                    <p className="text-[11px] text-muted-foreground">Est. time</p>
                  </div>
                </div>

                <div className="space-y-3">
                  {poll.status === "closed" ? (
                    <>
                      <div className="rounded-2xl border border-border bg-background p-3.5 text-xs text-muted-foreground">
                        This session is currently closed.
                      </div>
                      {poll.ceremony_unlocked && (
                        <Link href={`/ceremony?poll=${poll.slug}`} className="block">
                          <Button size="lg" className="w-full">
                            View Results Presentation
                            <ArrowRight className="h-4 w-4" />
                          </Button>
                        </Link>
                      )}
                    </>
                  ) : (
                    <Button type="button" size="lg" className="w-full" onClick={handleStart}>
                      <Sparkles className="h-4 w-4" />
                      Start Voting
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  )}

                  <p className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                    {poll.identity_mode === "full_anonymous"
                      ? "Open access — no sign-in or PIN required."
                      : poll.identity_mode === "hybrid_unlinked"
                      ? "Verified to prevent duplicates. Answers stay unlinked."
                      : "Verified submission. One completed response per person."}
                  </p>
                </div>
              </Card>
            </motion.section>
          )}

          {/* STAGE 2: IDENTITY */}
          {stage === "identity" && (
            <motion.section
              key="identity"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="flex flex-1 flex-col space-y-4"
            >
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-fit px-2 text-muted-foreground"
                onClick={() => setStage("welcome")}
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </Button>

              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight">
                  Verify your identity
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {inviteLocked && selectedParticipantObj
                    ? `Enter your personal 4-digit PIN for ${selectedParticipantObj.name}.`
                    : "Select your name and enter your personal 4-digit PIN."}
                </p>
              </div>

              {!(inviteLocked && selectedParticipantObj) && (
                <>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search your name..."
                      className="pl-10"
                    />
                  </div>

                  <div
                    className={`space-y-2 overflow-y-auto pr-1 transition-all ${
                      selectedParticipantObj ? "max-h-[38dvh]" : "max-h-[56dvh]"
                    }`}
                  >
                    {filteredParticipants.map((p) => {
                      const isSelected = p.id === selectedParticipantId;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            soundEngine.playSelect();
                            setSelectedParticipantId(p.id);
                            setAuthError(null);
                          }}
                          className={`flex w-full items-center justify-between rounded-2xl border p-3.5 text-left transition ${
                            isSelected
                              ? "border-primary bg-accent"
                              : "border-border bg-card hover:bg-accent/50"
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <AvatarBadge name={p.name} size="sm" highlight={isSelected} />
                            <div>
                              <p className="text-sm font-medium">{p.name}</p>
                              <p className="text-xs text-muted-foreground">
                                {p.voting_status === "completed"
                                  ? "Submitted"
                                  : p.voting_status === "in_progress"
                                  ? "In progress"
                                  : "Ready"}
                              </p>
                            </div>
                          </div>
                          {isSelected && <Check className="h-4 w-4" />}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              <AnimatePresence>
                {selectedParticipantObj && (
                  <motion.form
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    onSubmit={handleAuthenticate}
                  >
                    <Card>
                      <CardHeader className="pb-3">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <CardTitle className="text-sm font-medium">
                              Verify as {selectedParticipantObj.name}
                            </CardTitle>
                            <CardDescription>
                              {authMethod === "email"
                                ? "Enter your registered email address"
                                : "Enter your 4-digit verification PIN"}
                            </CardDescription>
                          </div>
                          {selectedParticipantObj.has_email && (
                            <div className="inline-flex items-center rounded-full border border-border/80 bg-muted/40 p-0.5 text-xs">
                              <button
                                type="button"
                                onClick={() => {
                                  setAuthMethod("pin");
                                  setAuthError(null);
                                }}
                                className={`cursor-pointer rounded-full px-3 py-1 font-medium transition-colors ${
                                  authMethod === "pin"
                                    ? "bg-background text-foreground shadow-xs"
                                    : "text-muted-foreground hover:text-foreground"
                                }`}
                              >
                                PIN
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAuthMethod("email");
                                  setAuthError(null);
                                }}
                                className={`cursor-pointer rounded-full px-3 py-1 font-medium transition-colors ${
                                  authMethod === "email"
                                    ? "bg-background text-foreground shadow-xs"
                                    : "text-muted-foreground hover:text-foreground"
                                }`}
                              >
                                Email
                              </button>
                            </div>
                          )}
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        {authMethod === "email" ? (
                          <Input
                            id="voter-email"
                            type="email"
                            value={verifyEmail}
                            onChange={(e) => setVerifyEmail(e.target.value)}
                            placeholder="you@example.com"
                            className="h-11 px-4 text-sm"
                            autoFocus
                          />
                        ) : (
                          <Input
                            id="voter-pin"
                            type="password"
                            inputMode="numeric"
                            maxLength={6}
                            value={pin}
                            onChange={(e) => setPin(e.target.value)}
                            placeholder="••••"
                            className="text-center font-mono text-lg tracking-[0.4em]"
                            autoFocus
                          />
                        )}
                        {emailCodeSentMsg && (
                          <p className="text-xs text-emerald-500">{emailCodeSentMsg}</p>
                        )}
                        {authError && (
                          <p className="text-xs text-destructive">{authError}</p>
                        )}
                        <Button
                          type="submit"
                          disabled={
                            authLoading ||
                            (authMethod === "email" ? !verifyEmail.trim() : !pin.trim())
                          }
                          className="w-full cursor-pointer"
                        >
                          {authLoading ? "Verifying..." : "Continue"}
                          <ArrowRight className="h-4 w-4" />
                        </Button>
                        {selectedParticipantObj.has_email && (
                          <button
                            type="button"
                            onClick={handleSendEmailCode}
                            disabled={sendingEmailCode}
                            className="w-full cursor-pointer pt-1 text-center text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline disabled:opacity-50"
                          >
                            {sendingEmailCode
                              ? "Sending email..."
                              : "Email me my PIN & invite link"}
                          </button>
                        )}
                      </CardContent>
                    </Card>
                  </motion.form>
                )}
              </AnimatePresence>
            </motion.section>
          )}

          {/* STAGE 3: QUESTIONS & POLLS */}
          {stage === "form" && activeQuestion && (
            <motion.section
              key="form"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-1 flex-col pb-36"
            >
              <div className="mb-6 space-y-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    Question {currentIdx + 1} of {questions.length}
                  </span>
                  <span>{activeQuestion.required ? "Required" : "Optional"}</span>
                </div>
                <Progress value={((currentIdx + 1) / questions.length) * 100} />
              </div>

              <AnimatePresence mode="wait" custom={direction}>
                <motion.div
                  key={activeQuestion.id}
                  custom={direction}
                  initial={{ opacity: 0, x: direction * 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: direction * -16 }}
                  transition={{ duration: 0.2 }}
                  className="flex flex-1 flex-col space-y-5"
                >
                  <div>
                    <h2 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
                      {activeQuestion.title}
                    </h2>
                    {activeQuestion.description && (
                      <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
                        {activeQuestion.description}
                      </p>
                    )}
                    {(activeQuestion.special_instruction ||
                      (activeQuestion.question_type === "multiple_choice" &&
                        (activeQuestion.min_selections != null ||
                          activeQuestion.max_selections != null))) && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        {activeQuestion.special_instruction && (
                          <span className="inline-flex items-center rounded-full border border-border bg-secondary px-3 py-1 text-xs font-medium text-foreground">
                            {activeQuestion.special_instruction}
                          </span>
                        )}
                        {activeQuestion.question_type === "multiple_choice" &&
                          (activeQuestion.max_selections != null ||
                            activeQuestion.min_selections != null) && (
                            <span className="inline-flex items-center rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground">
                              {activeQuestion.max_selections != null
                                ? `${(answers[activeQuestion.id]?.option_ids ?? []).length} / ${activeQuestion.max_selections} selected`
                                : `${(answers[activeQuestion.id]?.option_ids ?? []).length} selected (min ${activeQuestion.min_selections})`}
                            </span>
                          )}
                      </div>
                    )}
                  </div>

                  {activeQuestion.question_type === "single_choice" && (
                    <div className="grid grid-cols-1 gap-2.5 pb-4 md:grid-cols-2 lg:grid-cols-3">
                      {activeQuestion.options
                        .filter((opt) => {
                          if (
                            currentParticipant &&
                            opt.label.trim().toLowerCase() ===
                              currentParticipant.name.trim().toLowerCase()
                          ) {
                            return false;
                          }
                          const q = optionSearchQuery.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            opt.label.toLowerCase().includes(q) ||
                            (opt.description?.toLowerCase().includes(q) ?? false)
                          );
                        })
                        .map((opt) => {
                        const selectedId = answers[activeQuestion.id]?.option_id;
                        const hasSelection = Boolean(selectedId);
                        const isChosen = selectedId === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              soundEngine.playSelect();
                              if (isChosen) {
                                const next = { ...answers };
                                delete next[activeQuestion.id];
                                setAnswers(next);
                                persistProgress(next, currentIdx);
                              } else {
                                updateAnswer(activeQuestion.id, {
                                  question_id: activeQuestion.id,
                                  option_id: opt.id,
                                });
                              }
                            }}
                            className={`flex w-full items-center justify-between rounded-2xl border p-4 text-left transition-all duration-200 ${
                              isChosen
                                ? "border-primary bg-accent shadow-sm"
                                : hasSelection
                                ? "border-border bg-card opacity-40 blur-[1.5px] scale-[0.985] hover:opacity-85 hover:blur-none hover:scale-100"
                                : "border-border bg-card hover:bg-accent/50"
                            }`}
                          >
                            <div className="flex items-center gap-3.5 pr-3">
                              <AvatarBadge
                                name={opt.label}
                                avatarUrl={opt.avatar_url}
                                size="md"
                                highlight={isChosen}
                              />
                              <div>
                                <p className="text-sm font-semibold sm:text-base">{opt.label}</p>
                                {opt.description && (
                                  <p className="mt-0.5 text-xs text-muted-foreground">
                                    {opt.description}
                                  </p>
                                )}
                              </div>
                            </div>
                            <div
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                                isChosen
                                  ? "border-primary bg-primary text-primary-foreground"
                                  : "border-muted-foreground/30 text-transparent"
                              }`}
                            >
                              <Check className="h-3 w-3 stroke-[3]" />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {activeQuestion.question_type === "multiple_choice" && (
                    <div className="grid grid-cols-1 gap-2.5 pb-4 md:grid-cols-2 lg:grid-cols-3">
                      {activeQuestion.options
                        .filter((opt) => {
                          if (
                            currentParticipant &&
                            opt.label.trim().toLowerCase() ===
                              currentParticipant.name.trim().toLowerCase()
                          ) {
                            return false;
                          }
                          const q = optionSearchQuery.trim().toLowerCase();
                          if (!q) return true;
                          return opt.label.toLowerCase().includes(q);
                        })
                        .map((opt) => {
                        const currentIds = answers[activeQuestion.id]?.option_ids ?? [];
                        const isSelectionComplete =
                          activeQuestion.max_selections != null &&
                          currentIds.length >= activeQuestion.max_selections;
                        const isChosen = currentIds.includes(opt.id);
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              if (
                                !isChosen &&
                                activeQuestion.max_selections != null &&
                                currentIds.length >= activeQuestion.max_selections
                              ) {
                                return;
                              }
                              soundEngine.playSelect();
                              const nextIds = isChosen
                                ? currentIds.filter((id) => id !== opt.id)
                                : [...currentIds, opt.id];
                              updateAnswer(activeQuestion.id, {
                                question_id: activeQuestion.id,
                                option_ids: nextIds,
                              });
                            }}
                            className={`flex w-full items-center justify-between rounded-2xl border p-4 text-left transition-all duration-200 ${
                              isChosen
                                ? "border-primary bg-accent shadow-sm"
                                : isSelectionComplete
                                ? "border-border bg-card opacity-40 blur-[1.5px] scale-[0.985] hover:opacity-85 hover:blur-none hover:scale-100"
                                : "border-border bg-card hover:bg-accent/50"
                            }`}
                          >
                            <span className="text-sm font-medium sm:text-base">{opt.label}</span>
                            <div
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                                isChosen
                                  ? "border-primary bg-primary text-primary-foreground"
                                  : "border-muted-foreground/30 text-transparent"
                              }`}
                            >
                              <Check className="h-3 w-3 stroke-[3]" />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {activeQuestion.question_type === "rating" && (
                    <div className="grid grid-cols-5 gap-2.5 pt-2">
                      {[1, 2, 3, 4, 5].map((num) => {
                        const isChosen = answers[activeQuestion.id]?.rating_value === num;
                        return (
                          <button
                            key={num}
                            type="button"
                            onClick={() => {
                              soundEngine.playSelect();
                              updateAnswer(activeQuestion.id, {
                                question_id: activeQuestion.id,
                                rating_value: num,
                              });
                            }}
                            className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border py-5 transition ${
                              isChosen
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border bg-card hover:bg-accent/50"
                            }`}
                          >
                            <Star className={`h-5 w-5 ${isChosen ? "fill-current" : ""}`} />
                            <span className="font-mono text-sm font-semibold">{num}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {activeQuestion.question_type === "yes_no" && (
                    <div className="grid grid-cols-2 gap-3 pt-2">
                      {(["Yes", "No"] as const).map((val) => {
                        const isChosen = answers[activeQuestion.id]?.text_value === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => {
                              soundEngine.playSelect();
                              updateAnswer(activeQuestion.id, {
                                question_id: activeQuestion.id,
                                text_value: val,
                              });
                            }}
                            className={`rounded-full border py-5 text-base font-semibold transition ${
                              isChosen
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border bg-card hover:bg-accent/50"
                            }`}
                          >
                            {val}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {activeQuestion.question_type === "short_text" && (
                    <Input
                      type="text"
                      value={answers[activeQuestion.id]?.text_value ?? ""}
                      onChange={(e) =>
                        updateAnswer(activeQuestion.id, {
                          question_id: activeQuestion.id,
                          text_value: e.target.value,
                        })
                      }
                      placeholder="Type your short answer..."
                      className="h-11"
                    />
                  )}

                  {activeQuestion.question_type === "long_text" && (
                    <Textarea
                      rows={5}
                      value={answers[activeQuestion.id]?.text_value ?? ""}
                      onChange={(e) =>
                        updateAnswer(activeQuestion.id, {
                          question_id: activeQuestion.id,
                          text_value: e.target.value,
                        })
                      }
                      placeholder="Write your response here..."
                    />
                  )}
                </motion.div>
              </AnimatePresence>

              <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 backdrop-blur-md">
                <div className="mx-auto max-w-xl px-4 py-3 space-y-2.5">
                  <AnimatePresence>
                    {optionSearchOpen &&
                      (activeQuestion.question_type === "single_choice" ||
                        activeQuestion.question_type === "multiple_choice") && (
                        <motion.div
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 6 }}
                          className="relative"
                        >
                          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            type="text"
                            value={optionSearchQuery}
                            onChange={(e) => setOptionSearchQuery(e.target.value)}
                            placeholder="Find person or option..."
                            className="pl-10 pr-16"
                            autoFocus
                          />
                          {optionSearchQuery && (
                            <button
                              type="button"
                              onClick={() => setOptionSearchQuery("")}
                              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground"
                            >
                              Clear
                            </button>
                          )}
                        </motion.div>
                      )}
                  </AnimatePresence>

                  {/* Aesthetic Selected Choice Summary Pill */}
                  <AnimatePresence>
                    {isQuestionAnswered(activeQuestion, answers[activeQuestion.id]) && (
                      <motion.div
                        initial={{ opacity: 0, y: 6, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 6, scale: 0.98 }}
                        transition={{ type: "spring", stiffness: 380, damping: 28 }}
                        className="flex items-center justify-between gap-3 rounded-full border border-border bg-secondary px-4 py-2.5 shadow-sm"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                            <Check className="h-3 w-3 stroke-[3]" />
                          </span>
                          <span className="text-xs text-muted-foreground">Selected</span>
                          <span className="truncate text-sm font-semibold text-foreground">
                            {formatAnswerPreview(activeQuestion)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const copy = { ...answers };
                            delete copy[activeQuestion.id];
                            setAnswers(copy);
                          }}
                          className="shrink-0 rounded-full border border-border bg-background px-3 py-1 text-[11px] font-medium text-muted-foreground transition hover:text-foreground"
                        >
                          Clear
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {(() => {
                    const answered = isQuestionAnswered(activeQuestion, answers[activeQuestion.id]);
                    const minNeeded =
                      activeQuestion.question_type === "multiple_choice"
                        ? activeQuestion.min_selections ?? 1
                        : 1;
                    const pickedCount =
                      activeQuestion.question_type === "multiple_choice"
                        ? answers[activeQuestion.id]?.option_ids?.length ?? 0
                        : 0;
                    const showMultiCue =
                      activeQuestion.question_type === "multiple_choice" &&
                      minNeeded > 1 &&
                      !answered;
                    const remaining = Math.max(0, minNeeded - pickedCount);
                    const hasNextSlot = !activeQuestion.required || answered || showMultiCue;

                    return (
                      <div className="flex items-center gap-2.5">
                        {currentIdx > 0 && (
                          <Button type="button" variant="outline" onClick={goPrevQuestion}>
                            <ArrowLeft className="h-4 w-4" />
                            Prev
                          </Button>
                        )}

                        {(activeQuestion.question_type === "single_choice" ||
                          activeQuestion.question_type === "multiple_choice") && (
                          <Button
                            type="button"
                            variant={optionSearchOpen ? "secondary" : "outline"}
                            size={hasNextSlot ? "icon" : "default"}
                            className={!hasNextSlot ? "flex-1" : undefined}
                            onClick={() => {
                              setOptionSearchOpen((o) => {
                                if (o) setOptionSearchQuery("");
                                return !o;
                              });
                            }}
                            aria-label="Search options"
                            title="Search options"
                          >
                            <Search className="h-4 w-4" />
                            {!hasNextSlot && <span>Search</span>}
                          </Button>
                        )}

                        {(!activeQuestion.required || answered) && (
                          <motion.div
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            className="flex-1"
                          >
                            <Button type="button" className="w-full" onClick={goNextQuestion}>
                              {currentIdx === questions.length - 1 ? "Review Answers" : "Next"}
                              <ArrowRight className="h-4 w-4" />
                            </Button>
                          </motion.div>
                        )}

                        {showMultiCue && activeQuestion.required && (
                          <motion.div
                            key={`cue-${pickedCount}`}
                            initial={{ opacity: 0.7, scale: 0.98 }}
                            animate={{ opacity: 1, scale: 1 }}
                            className="flex flex-1 items-center justify-center gap-2.5 rounded-full border border-border bg-secondary/80 px-4 py-2.5 text-xs font-medium text-foreground"
                          >
                            <span className="flex items-center gap-1">
                              {Array.from({ length: Math.min(minNeeded, 6) }).map((_, i) => (
                                <span
                                  key={i}
                                  className={`h-2 w-2 rounded-full transition-colors ${
                                    i < pickedCount
                                      ? "bg-foreground"
                                      : "bg-muted-foreground/30"
                                  }`}
                                />
                              ))}
                            </span>
                            <span>
                              {pickedCount === 0
                                ? `Pick ${minNeeded} to continue`
                                : `Pick ${remaining} more to continue`}
                            </span>
                          </motion.div>
                        )}
                      </div>
                    );
                  })()}

                  <p className="flex items-center justify-center gap-1 pt-0.5 text-[11px] text-muted-foreground">
                    <span>Made with</span>
                    <Heart className="h-3 w-3 fill-foreground text-foreground" />
                    <span>by</span>
                    <span className="font-medium text-foreground">Mukunzi</span>
                  </p>
                </div>
              </div>
            </motion.section>
          )}

          {/* STAGE 4: REVIEW */}
          {stage === "review" && (() => {
            const answeredCount = questions.filter((q) =>
              isQuestionAnswered(q, answers[q.id])
            ).length;
            const missingRequired = questions.filter(
              (q) => q.required && !isQuestionAnswered(q, answers[q.id])
            ).length;
            const pct =
              questions.length > 0
                ? Math.round((answeredCount / questions.length) * 100)
                : 100;

            return (
              <motion.section
                key="review"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="flex flex-1 flex-col space-y-6 pb-36"
              >
                <div className="rounded-3xl border border-border bg-card p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <Badge variant="secondary">Final Check</Badge>
                      <h2 className="mt-2.5 font-display text-2xl font-bold tracking-tight sm:text-3xl">
                        Review your submission
                      </h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Tap any card to jump back and adjust your choice before sealing.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 rounded-full border border-border bg-background px-3.5 py-1.5 text-xs">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          missingRequired === 0 ? "bg-emerald-400" : "bg-amber-400"
                        }`}
                      />
                      <span className="font-medium text-foreground">
                        {missingRequired === 0
                          ? "Ready to submit"
                          : `${missingRequired} required left`}
                      </span>
                    </div>
                  </div>
                  <div className="mt-4 flex items-center gap-3">
                    <Progress value={pct} className="h-1.5 flex-1" />
                    <span className="shrink-0 font-mono text-xs text-muted-foreground">
                      {answeredCount}/{questions.length}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {questions.map((q, idx) => {
                    const answered = isQuestionAnswered(q, answers[q.id]);
                    const preview = formatAnswerPreview(q);
                    const needsAttention = q.required && !answered;

                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => {
                          setDirection(-1);
                          setCurrentIdx(idx);
                          setStage("form");
                        }}
                        className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition-all ${
                          needsAttention
                            ? "border-amber-500/50 bg-card hover:bg-accent/50"
                            : "border-border bg-card hover:border-primary/40 hover:bg-accent/40"
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <Badge variant="outline" className="px-2 py-0.5 font-mono text-[10px]">
                              Q{idx + 1}
                            </Badge>
                            <span className="rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] text-muted-foreground transition group-hover:text-foreground">
                              Edit
                            </span>
                          </div>
                          <p className="line-clamp-2 text-xs font-medium text-muted-foreground">
                            {q.title}
                          </p>
                        </div>

                        <div className="mt-3.5 border-t border-border/60 pt-3">
                          {!answered ? (
                            <span
                              className={`text-xs font-medium ${
                                needsAttention ? "text-amber-400" : "text-muted-foreground italic"
                              }`}
                            >
                              {needsAttention ? "Required — tap to answer" : "Skipped"}
                            </span>
                          ) : q.question_type === "multiple_choice" ? (
                            <div className="flex flex-wrap gap-1.5">
                              {preview.split(", ").map((item, i) => (
                                <Badge key={i} variant="secondary" className="text-xs">
                                  {item}
                                </Badge>
                              ))}
                            </div>
                          ) : q.question_type === "single_choice" ? (
                            <div className="flex items-center gap-2.5">
                              <AvatarBadge name={preview} size="sm" highlight />
                              <span className="truncate text-sm font-semibold text-foreground">
                                {preview}
                              </span>
                            </div>
                          ) : (
                            <p className="line-clamp-2 text-sm font-semibold text-foreground">
                              {preview}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {submitError && (
                  <Card className="p-3.5 text-xs text-muted-foreground">{submitError}</Card>
                )}

                <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 backdrop-blur-md">
                  <div className="mx-auto max-w-4xl space-y-2.5 px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setDirection(-1);
                          setCurrentIdx(Math.max(0, questions.length - 1));
                          setStage("form");
                        }}
                      >
                        <ArrowLeft className="h-4 w-4" />
                        Back
                      </Button>
                      <Button
                        type="button"
                        size="lg"
                        className="flex-1"
                        disabled={!allRequiredAnswered || submitLoading}
                        onClick={handleSubmit}
                      >
                        <Lock className="h-4 w-4" />
                        {submitLoading ? "Submitting..." : "Submit Response"}
                      </Button>
                    </div>
                    <p className="flex items-center justify-center gap-1 pt-0.5 text-[11px] text-muted-foreground">
                      <span>Made with</span>
                      <Heart className="h-3 w-3 fill-foreground text-foreground" />
                      <span>by</span>
                      <span className="font-medium text-foreground">Mukunzi</span>
                    </p>
                  </div>
                </div>
              </motion.section>
            );
          })()}

          {/* STAGE 5: COMPLETION */}
          {stage === "completed" && poll && (() => {
            const respondentName = previewMode
              ? "Preview"
              : poll.identity_mode === "full_anonymous"
              ? "Anonymous"
              : currentParticipant?.name ?? "Verified";

            return (
              <motion.section
                key="completed"
                initial={{ opacity: 0, scale: 0.97, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ type: "spring", stiffness: 320, damping: 28 }}
                className="my-auto mx-auto w-full max-w-md py-6"
              >
                <Card className="border-border bg-card p-6 sm:p-8 text-center space-y-6">
                  <div className="flex flex-col items-center">
                    <motion.div
                      initial={{ scale: 0.6, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ type: "spring", stiffness: 380, damping: 22, delay: 0.05 }}
                      className="flex h-14 w-14 items-center justify-center rounded-full border border-border bg-secondary shadow-sm"
                    >
                      <Check className="h-6 w-6 text-foreground stroke-[2.5]" />
                    </motion.div>
                  </div>

                  <div className="space-y-2">
                    <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
                      {poll.completion_headline}
                    </h1>
                    {poll.completion_message && (
                      <p className="mx-auto max-w-sm text-sm leading-relaxed text-muted-foreground">
                        {poll.completion_message}
                      </p>
                    )}
                  </div>

                  <div className="rounded-2xl border border-border bg-background p-4 text-left space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <AvatarBadge name={respondentName} size="sm" highlight />
                        <p className="text-sm font-semibold text-foreground">{respondentName}</p>
                      </div>
                      <Badge variant="outline" className="text-[10px]">
                        {questions.length} Qs
                      </Badge>
                    </div>
                    {submittedAt && (
                      <div className="flex items-center justify-between border-t border-border/60 pt-2.5 text-xs">
                        <span className="text-muted-foreground">Submitted</span>
                        <span className="font-mono tabular-nums text-foreground">
                          {new Date(submittedAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    {poll.ceremony_unlocked && (
                      <Link href={`/ceremony?poll=${poll.slug}`} className="block w-full">
                        <Button size="lg" className="w-full">
                          Watch Ceremony Presentation
                          <ArrowRight className="h-4 w-4" />
                        </Button>
                      </Link>
                    )}

                    {!previewMode && (
                      <Button
                        type="button"
                        variant="outline"
                        size="default"
                        className="w-full"
                        onClick={handleSwitchVoter}
                      >
                        {poll.identity_mode === "full_anonymous"
                          ? "Submit another response"
                          : "Switch respondent"}
                      </Button>
                    )}
                  </div>
                </Card>
              </motion.section>
            );
          })()}
        </AnimatePresence>
      </main>

      {/* Persistent User-Side Footer */}
      <footer className="border-t border-border/60 py-4 text-center">
        <p className="inline-flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          <span>Made with</span>
          <Heart className="h-3.5 w-3.5 fill-foreground text-foreground" />
          <span>by</span>
          <span className="font-medium text-foreground">Mukunzi</span>
        </p>
      </footer>
    </div>
  );
}
