"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import confetti from "canvas-confetti";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { AvatarBadge } from "@/components/AvatarBadge";
import {
  CEREMONY_THEME_META,
  CeremonyBackdrop,
} from "@/components/CeremonyBackdrop";
import {
  WinnerRevealStage,
  type ActiveRevealStyle,
} from "@/components/CeremonyReveals";
import { ChromeDinoPrank } from "@/components/ChromeDinoPrank";
import { Button } from "@/components/ui/button";
import { soundEngine } from "@/lib/sound";
import {
  CEREMONY_REVEAL_STYLES,
  DEFAULT_CEREMONY_CONFIG,
  type CeremonyConfig,
  type CeremonyPrankType,
  type QuestionResult,
  type ResultsPayload,
} from "@/lib/types";

function CountUp({ target, suffix = "" }: { target: number; suffix?: string }) {
  const [val, setVal] = useState(0);
  useEffect(() => {
    let frame = 0;
    const totalFrames = 36;
    const timer = setInterval(() => {
      frame += 1;
      const progress = Math.min(1, frame / totalFrames);
      const eased = 1 - Math.pow(1 - progress, 3);
      setVal(Math.round(target * eased));
      if (frame >= totalFrames) clearInterval(timer);
    }, 24);
    return () => clearInterval(timer);
  }, [target]);

  return (
    <span>
      {val}
      {suffix}
    </span>
  );
}

type PrankStage =
  | { kind: "none" }
  | { kind: "arcade"; mode: ActiveRevealStyle }
  | { kind: "dino_offline"; phase: "offline" | "gotcha" }
  | { kind: "lag_freeze"; phase: "stutter" | "buffering" | "retrying" }
  | {
      kind: "fake_winner";
      fakeName: string;
      fakeAvatar: string | null;
      phase: "announce" | "scratch";
    };

function CeremonyInner() {
  const searchParams = useSearchParams();
  const pollParam = searchParams.get("poll");

  const [data, setData] = useState<ResultsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [slideIdx, setSlideIdx] = useState(0);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [prankStage, setPrankStage] = useState<PrankStage>({ kind: "none" });
  const [isRevealing, setIsRevealing] = useState(false);
  const [paused, setPaused] = useState(false);
  const [autoplay, setAutoplay] = useState(true);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const autoPrankUsedRef = useRef(0);
  const timersRef = useRef<number[]>([]);

  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => {
    return () => clearAllTimers();
  }, [clearAllTimers]);

  useEffect(() => {
    const url = pollParam
      ? `/api/ceremony/data?poll=${encodeURIComponent(pollParam)}`
      : "/api/ceremony/data";
    fetch(url, { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) {
          setError(json.error || "Presentation is currently locked.");
          return;
        }
        const payload = json as ResultsPayload;
        setData(payload);
        if (payload.poll?.ceremony_config?.autoplay !== undefined) {
          setAutoplay(payload.poll.ceremony_config.autoplay);
        }
      })
      .catch(() => setError("Failed to load presentation data."))
      .finally(() => setLoading(false));
  }, [pollParam]);

  const config: CeremonyConfig = useMemo(() => {
    const raw = data?.poll?.ceremony_config;
    if (!raw) return DEFAULT_CEREMONY_CONFIG;
    return {
      ...DEFAULT_CEREMONY_CONFIG,
      ...raw,
      enabled_pranks: Array.isArray(raw.enabled_pranks)
        ? raw.enabled_pranks
        : DEFAULT_CEREMONY_CONFIG.enabled_pranks,
      question_copy: raw.question_copy ?? {},
    };
  }, [data]);

  const themeMeta = CEREMONY_THEME_META[config.theme_preset] ?? CEREMONY_THEME_META.monochrome;

  const totalSlides = data ? 4 + data.questions.length : 0;
  const isQuestionSlide =
    data !== null && slideIdx >= 3 && slideIdx < 3 + data.questions.length;
  const activeQuestion: QuestionResult | null =
    isQuestionSlide && data ? data.questions[slideIdx - 3] : null;
  const isRevealed = activeQuestion ? Boolean(revealedIds[activeQuestion.question_id]) : false;
  const isFinalSlide = totalSlides > 0 && slideIdx === totalSlides - 1;

  const fireConfetti = useCallback(
    (count = 110) => {
      confetti({
        particleCount: count,
        spread: 85,
        origin: { y: 0.56 },
        colors: themeMeta.confetti,
      });
    },
    [themeMeta.confetti]
  );

  const finishReveal = useCallback(
    (questionId: string) => {
      setPrankStage({ kind: "none" });
      setIsRevealing(false);
      setRevealedIds((prev) => ({ ...prev, [questionId]: true }));
      soundEngine.playCelebration();
      fireConfetti(120);
    },
    [fireConfetti]
  );

  const getRevealModeForQuestion = useCallback(
    (q: QuestionResult, qIdx: number): ActiveRevealStyle => {
      const override = config.question_copy[q.question_id]?.reveal_style;
      const style = override && override !== "auto" ? override : config.reveal_style;
      if (style && style !== "auto") {
        return style;
      }
      return CEREMONY_REVEAL_STYLES[qIdx % CEREMONY_REVEAL_STYLES.length].id;
    },
    [config.question_copy, config.reveal_style]
  );

  const pickPrankForQuestion = useCallback(
    (q: QuestionResult, qIdx: number, totalQuestions: number): CeremonyPrankType | null => {
      const override = config.question_copy[q.question_id]?.prank;
      if (override === "none") return null;
      if (override === "dino_offline" || override === "lag_freeze" || override === "fake_winner") {
        if (override === "fake_winner") {
          const hasFake =
            q.runner_up ||
            q.standings.some((s) => !q.winners.some((w) => w.option_id === s.option_id));
          if (!hasFake) return "dino_offline";
        }
        return override;
      }

      if (!config.enable_pranks || config.enabled_pranks.length === 0) return null;

      // Keep automatic pranks rare so they never become predictable
      const maxAutoPranks =
        config.prank_intensity === "chaotic"
          ? Math.max(2, Math.ceil(totalQuestions / 2))
          : config.prank_intensity === "balanced"
          ? 2
          : 1;

      if (autoPrankUsedRef.current >= maxAutoPranks) return null;

      // Prefer firing on a later slide (or last slide if none used yet)
      const isTargetSlide =
        qIdx === Math.floor(totalQuestions / 2) ||
        (qIdx === totalQuestions - 1 && autoPrankUsedRef.current === 0);

      if (!isTargetSlide && config.prank_intensity !== "chaotic") return null;

      let pool = [...config.enabled_pranks];
      const hasFake =
        q.runner_up ||
        q.standings.some((s) => !q.winners.some((w) => w.option_id === s.option_id));
      if (!hasFake) pool = pool.filter((p) => p !== "fake_winner");
      if (pool.length === 0) return null;

      const chosen = pool[autoPrankUsedRef.current % pool.length];
      autoPrankUsedRef.current += 1;
      return chosen;
    },
    [config.enable_pranks, config.enabled_pranks, config.prank_intensity, config.question_copy]
  );

  const startArcadeOrFinish = useCallback(
    (q: QuestionResult, qIdx: number) => {
      if (q.winners.length > 0 && q.standings.length > 1) {
        const mode = getRevealModeForQuestion(q, qIdx);
        setPrankStage({ kind: "arcade", mode });
      } else {
        finishReveal(q.question_id);
      }
    },
    [finishReveal, getRevealModeForQuestion]
  );

  const revealSlide = useCallback(() => {
    if (!activeQuestion || isRevealed || isRevealing || !data) return;
    clearAllTimers();
    setIsRevealing(true);

    const q = activeQuestion;
    const qId = q.question_id;
    const qIdx = slideIdx - 3;

    const chosenPrank = pickPrankForQuestion(q, qIdx, data.questions.length);

    if (!chosenPrank) {
      startArcadeOrFinish(q, qIdx);
      return;
    }

    // PRANK 1: Chrome Dino "There is no Internet connection"
    if (chosenPrank === "dino_offline") {
      setPrankStage({ kind: "dino_offline", phase: "offline" });
      schedule(() => {
        setPrankStage({ kind: "dino_offline", phase: "gotcha" });
      }, 4200);
      schedule(() => {
        startArcadeOrFinish(q, qIdx);
      }, 5500);
      return;
    }

    // PRANK 2: Lag & Buffering Freeze
    if (chosenPrank === "lag_freeze") {
      setPrankStage({ kind: "lag_freeze", phase: "stutter" });
      schedule(() => {
        setPrankStage({ kind: "lag_freeze", phase: "buffering" });
      }, 900);
      schedule(() => {
        setPrankStage({ kind: "lag_freeze", phase: "retrying" });
      }, 3100);
      schedule(() => {
        startArcadeOrFinish(q, qIdx);
      }, 4900);
      return;
    }

    // PRANK 3: Bait-and-Switch Winner
    if (chosenPrank === "fake_winner") {
      const fakeCandidate =
        q.runner_up ||
        q.standings.find((s) => !q.winners.some((w) => w.option_id === s.option_id));
      if (!fakeCandidate) {
        startArcadeOrFinish(q, qIdx);
        return;
      }
      soundEngine.playCelebration();
      fireConfetti(35);
      setPrankStage({
        kind: "fake_winner",
        fakeName: fakeCandidate.label,
        fakeAvatar: fakeCandidate.avatar_url,
        phase: "announce",
      });
      schedule(() => {
        soundEngine.playRecordScratch();
        setPrankStage({
          kind: "fake_winner",
          fakeName: fakeCandidate.label,
          fakeAvatar: fakeCandidate.avatar_url,
          phase: "scratch",
        });
      }, 2800);
      schedule(() => {
        startArcadeOrFinish(q, qIdx);
      }, 4800);
    }
  }, [
    activeQuestion,
    isRevealed,
    isRevealing,
    data,
    clearAllTimers,
    slideIdx,
    pickPrankForQuestion,
    startArcadeOrFinish,
    schedule,
    fireConfetti,
  ]);

  // Autoplay duration for the current slide state
  const currentAutoDurationMs = useMemo(() => {
    if (!autoplay || paused || isRevealing || isFinalSlide || !data) return null;
    if (slideIdx === 0) return 4000;
    if (slideIdx === 1) return 4600;
    if (slideIdx === 2) return 5000;
    if (isQuestionSlide && !isRevealed) return 3200;
    if (isQuestionSlide && isRevealed) return 5400;
    return null;
  }, [autoplay, paused, isRevealing, isFinalSlide, data, slideIdx, isQuestionSlide, isRevealed]);

  useEffect(() => {
    if (currentAutoDurationMs === null) return;
    const id = window.setTimeout(() => {
      if (isQuestionSlide && !isRevealed) {
        revealSlide();
      } else {
        soundEngine.playNext();
        setSlideIdx((prev) => Math.min(totalSlides - 1, prev + 1));
      }
    }, currentAutoDurationMs);
    return () => window.clearTimeout(id);
  }, [currentAutoDurationMs, isQuestionSlide, isRevealed, revealSlide, totalSlides]);

  const goNext = useCallback(() => {
    if (!data || isRevealing) return;
    if (isQuestionSlide && !isRevealed) {
      revealSlide();
      return;
    }
    soundEngine.playNext();
    setSlideIdx((prev) => Math.min(totalSlides - 1, prev + 1));
  }, [data, isRevealing, isQuestionSlide, isRevealed, revealSlide, totalSlides]);

  const goPrev = useCallback(() => {
    if (isRevealing) return;
    soundEngine.playNext();
    setSlideIdx((prev) => Math.max(0, prev - 1));
  }, [isRevealing]);

  const restart = useCallback(() => {
    clearAllTimers();
    setIsRevealing(false);
    setPrankStage({ kind: "none" });
    autoPrankUsedRef.current = 0;
    setRevealedIds({});
    setSlideIdx(0);
    setPaused(false);
  }, [clearAllTimers]);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      soundEngine.setMuted(!m);
      return !m;
    });
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (prankStage.kind === "dino_offline") return;
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        goNext();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goPrev();
      } else if (e.key.toLowerCase() === "p") {
        setPaused((p) => !p);
      } else if (e.key.toLowerCase() === "r") {
        restart();
      } else if (e.key.toLowerCase() === "m") {
        toggleMute();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goNext, goPrev, restart, toggleMute, prankStage.kind]);

  if (loading) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-[#0A0A0A] text-xs uppercase tracking-[0.25em] text-white/50">
        Loading
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center bg-[#0A0A0A] px-6 text-center text-white">
        <div className="w-full max-w-md border border-white/15 bg-black p-8 text-left">
          <div className="mb-5 flex h-10 w-10 items-center justify-center border border-white/20">
            <Lock className="h-4 w-4 text-white/80" />
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Presentation Locked</h1>
          <p className="mt-2 text-sm text-white/60">{error}</p>
          <div className="mt-6 flex gap-3">
            <Link href="/">
              <Button variant="outline" className="border-white/20 text-white hover:bg-white/10">
                Public Form
              </Button>
            </Link>
            <Link href="/admin">
              <Button>Admin Panel</Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const activeCopy = activeQuestion
    ? config.question_copy[activeQuestion.question_id]
    : undefined;

  return (
    <div
      ref={containerRef}
      className="relative flex min-h-dvh w-full flex-col justify-between overflow-hidden text-white select-none"
    >
      <CeremonyBackdrop config={config} />

      {/* Chrome Dino "No Internet" Prank Overlay */}
      {isRevealing && prankStage.kind === "dino_offline" && (
        <ChromeDinoPrank phase={prankStage.phase} />
      )}

      {/* Left / Right Invisible Tap Zones for Effortless Navigation */}
      {!isRevealing && (
        <>
          <button
            type="button"
            onClick={goPrev}
            disabled={slideIdx === 0}
            aria-label="Previous slide"
            className="fixed inset-y-16 left-0 z-10 w-1/5 cursor-w-resize opacity-0 disabled:pointer-events-none"
          />
          <button
            type="button"
            onClick={goNext}
            disabled={isFinalSlide}
            aria-label="Next slide"
            className="fixed inset-y-16 right-0 z-10 w-1/5 cursor-e-resize opacity-0 disabled:pointer-events-none"
          />
        </>
      )}

      {/* Top Stories Progress Bar */}
      <header className="relative z-20 mx-auto flex w-full max-w-6xl items-center gap-1.5 px-6 pt-5 sm:px-12">
        {Array.from({ length: totalSlides }).map((_, idx) => {
          const filled = idx < slideIdx;
          const current = idx === slideIdx;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => {
                if (!isRevealing) setSlideIdx(idx);
              }}
              aria-label={`Slide ${idx + 1}`}
              className="h-[3px] flex-1 overflow-hidden bg-white/15 transition hover:bg-white/30"
            >
              {filled ? (
                <div
                  className="h-full w-full"
                  style={{ backgroundColor: themeMeta.accent }}
                />
              ) : current && currentAutoDurationMs ? (
                <motion.div
                  key={`${slideIdx}-${isRevealed ? "rev" : "unrev"}-${autoplay}-${paused}`}
                  initial={{ width: "0%" }}
                  animate={{ width: "100%" }}
                  transition={{
                    duration: currentAutoDurationMs / 1000,
                    ease: "linear",
                  }}
                  className="h-full"
                  style={{ backgroundColor: themeMeta.accent }}
                />
              ) : current ? (
                <div
                  className="h-full w-1/2"
                  style={{ backgroundColor: themeMeta.accent }}
                />
              ) : null}
            </button>
          );
        })}
      </header>

      {/* Main Editorial Stage */}
      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 py-10 sm:px-12">
        <AnimatePresence mode="wait">
          {/* SLIDE 0: OPENING */}
          {slideIdx === 0 && (
            <motion.div
              key="slide-opening"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.45 }}
              className="max-w-5xl"
            >
              <p
                className="font-mono text-xs uppercase tracking-[0.25em]"
                style={{ color: themeMeta.accent }}
              >
                {config.opening_eyebrow || data.poll.title}
              </p>
              <h1 className="mt-5 font-display text-5xl font-bold leading-[0.95] tracking-tight sm:text-8xl">
                {config.opening_headline}
              </h1>
              <div className="mt-8 flex flex-col gap-6 border-t border-white/15 pt-6 sm:flex-row sm:items-end sm:justify-between">
                <p className="max-w-xl text-base text-white/70 sm:text-xl">
                  {config.opening_subtext || data.poll.description}
                </p>
                <span className="font-mono text-xs uppercase tracking-[0.2em] text-white/45">
                  {data.poll.title}
                </span>
              </div>
            </motion.div>
          )}

          {/* SLIDE 1: THE TURNOUT */}
          {slideIdx === 1 && (
            <motion.div
              key="slide-numbers"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.45 }}
              className="w-full"
            >
              <div className="flex flex-col justify-between gap-4 border-b border-white/15 pb-8 sm:flex-row sm:items-end">
                <h2 className="font-display text-4xl font-bold tracking-tight sm:text-6xl">
                  {config.numbers_headline}
                </h2>
                <p className="max-w-sm text-sm text-white/65 sm:text-right sm:text-base">
                  {config.numbers_subtext}
                </p>
              </div>

              <div className="mt-10 grid grid-cols-2 gap-y-10 sm:grid-cols-4 sm:gap-x-8">
                <EditorialStat label="Ballots Cast" value={data.wrapped_stats.total_submissions} />
                <EditorialStat label="Decisions" value={data.wrapped_stats.total_answers_cast} />
                <EditorialStat label="Categories" value={data.wrapped_stats.total_questions} />
                <EditorialStat
                  label="Turnout"
                  value={data.wrapped_stats.participation_percentage}
                  suffix="%"
                  accent={themeMeta.accent}
                />
              </div>
            </motion.div>
          )}

          {/* SLIDE 2: BEFORE WE NAME NAMES */}
          {slideIdx === 2 && (
            <motion.div
              key="slide-wrapped"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.45 }}
              className="w-full"
            >
              <div className="flex flex-col justify-between gap-4 border-b border-white/15 pb-8 sm:flex-row sm:items-end">
                <h2 className="font-display text-4xl font-bold tracking-tight sm:text-6xl">
                  {config.highlights_headline}
                </h2>
                <p className="max-w-sm text-sm text-white/65 sm:text-right sm:text-base">
                  {config.highlights_subtext}
                </p>
              </div>

              <div className="mt-8 divide-y divide-white/10">
                {data.wrapped_stats.most_competitive_question && (
                  <EditorialRow
                    kicker="Closest Margin"
                    headline={data.wrapped_stats.most_competitive_question.title}
                    detail={`Decided by ${data.wrapped_stats.most_competitive_question.margin} vote${
                      data.wrapped_stats.most_competitive_question.margin === 1 ? "" : "s"
                    }.`}
                    accent={themeMeta.accent}
                  />
                )}
                {data.wrapped_stats.most_unanimous_question && (
                  <EditorialRow
                    kicker="Biggest Landslide"
                    headline={data.wrapped_stats.most_unanimous_question.winner_name}
                    detail={`Took ${data.wrapped_stats.most_unanimous_question.percentage}% in ${data.wrapped_stats.most_unanimous_question.title}.`}
                    accent={themeMeta.accent}
                  />
                )}
                {data.wrapped_stats.closest_result && (
                  <EditorialRow
                    kicker="Head to Head"
                    headline={data.wrapped_stats.closest_result.title}
                    detail={`${data.wrapped_stats.closest_result.winner_votes} vs ${data.wrapped_stats.closest_result.runner_up_votes}.`}
                    accent={themeMeta.accent}
                  />
                )}
              </div>
            </motion.div>
          )}

          {/* QUESTION SLIDES */}
          {isQuestionSlide && activeQuestion && (
            <motion.div
              key={`q-${activeQuestion.question_id}`}
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.4 }}
              className="w-full"
            >
              <div className="flex items-baseline justify-between border-b border-white/15 pb-5">
                <span
                  className="font-mono text-xs uppercase tracking-[0.22em]"
                  style={{ color: themeMeta.accent }}
                >
                  {String(slideIdx - 2).padStart(2, "0")} /{" "}
                  {String(data.questions.length).padStart(2, "0")}
                </span>
                <span className="font-mono text-xs text-white/45">
                  {activeQuestion.total_responses} responses
                </span>
              </div>

              <h2 className="mt-6 font-display text-4xl font-bold leading-[1.02] tracking-tight sm:text-6xl">
                {activeQuestion.title}
              </h2>

              <p className="mt-3 max-w-2xl text-base text-white/70 sm:text-xl">
                {!isRevealed
                  ? activeCopy?.intro_line || activeQuestion.description
                  : activeCopy?.reveal_line || activeQuestion.description}
              </p>

              {/* REVEALING / PRANK / ARCADE STAGE */}
              {isRevealing && prankStage.kind !== "none" ? (
                <div className="mt-8">
                  {prankStage.kind === "arcade" && activeQuestion.winners[0] && (
                    <WinnerRevealStage
                      style={prankStage.mode}
                      options={activeQuestion.standings}
                      winner={activeQuestion.winners[0]}
                      accent={themeMeta.accent}
                      onComplete={() => finishReveal(activeQuestion.question_id)}
                    />
                  )}

                  {prankStage.kind === "lag_freeze" && (
                    <div className="mt-8 w-full max-w-md space-y-4">
                      {prankStage.phase === "stutter" ? (
                        <p className="font-mono text-xs uppercase tracking-[0.22em] text-white/40">
                          Loading results…
                        </p>
                      ) : (
                        <div className="space-y-3">
                          <div className="flex items-center gap-3 text-white/85">
                            <Loader2 className="h-5 w-5 animate-spin text-white/70" />
                            <span className="font-mono text-sm">
                              {prankStage.phase === "buffering"
                                ? "Buffering… 98%"
                                : "Connection lost. Retrying (1/3)…"}
                            </span>
                          </div>
                          <div className="h-[2px] w-full bg-white/10">
                            <div
                              className="h-full bg-white/70 transition-all duration-700"
                              style={{
                                width: prankStage.phase === "buffering" ? "98%" : "34%",
                              }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {prankStage.kind === "fake_winner" && (
                    <div className="mt-8 w-full">
                      {prankStage.phase === "announce" ? (
                        <motion.div
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="flex items-center gap-6"
                        >
                          <AvatarBadge
                            name={prankStage.fakeName}
                            avatarUrl={prankStage.fakeAvatar}
                            size="xl"
                            highlight
                          />
                          <div>
                            <p
                              className="font-mono text-xs uppercase tracking-[0.22em]"
                              style={{ color: themeMeta.accent }}
                            >
                              Winner
                            </p>
                            <h3 className="mt-1 font-display text-4xl font-bold sm:text-6xl">
                              {prankStage.fakeName}
                            </h3>
                          </div>
                        </motion.div>
                      ) : (
                        <motion.div
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          className="space-y-2 border-l-2 border-white pl-5"
                        >
                          <p className="font-mono text-xs uppercase tracking-[0.25em] text-white/60">
                            Hold on
                          </p>
                          <p className="font-display text-3xl font-bold sm:text-4xl">
                            Wrong envelope. Recounting…
                          </p>
                        </motion.div>
                      )}
                    </div>
                  )}
                </div>
              ) : !isRevealed ? (
                /* CONTENDERS */
                <div className="mt-10 space-y-8">
                  {activeQuestion.standings.length > 0 && (
                    <div className="flex flex-wrap gap-x-8 gap-y-4">
                      {activeQuestion.standings.map((opt) => (
                        <div key={opt.option_id} className="flex items-center gap-3">
                          <AvatarBadge name={opt.label} avatarUrl={opt.avatar_url} size="sm" />
                          <span className="text-base font-medium text-white/90 sm:text-lg">
                            {opt.label}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {!autoplay && (
                    <Button
                      size="lg"
                      onClick={revealSlide}
                      className="rounded-none px-7 font-semibold text-black"
                      style={{ backgroundColor: themeMeta.accent }}
                    >
                      Reveal Winner
                    </Button>
                  )}
                </div>
              ) : (
                /* REVEALED WINNER */
                <motion.div
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4 }}
                  className="mt-10"
                >
                  {activeQuestion.question_type === "rating" ? (
                    <div className="border-l-2 pl-6" style={{ borderColor: themeMeta.accent }}>
                      <p
                        className="font-display text-6xl font-bold tabular-nums sm:text-8xl"
                        style={{ color: themeMeta.accent }}
                      >
                        {activeQuestion.average_rating ?? "—"}
                        <span className="text-3xl text-white/40"> / 5</span>
                      </p>
                      <p className="mt-2 font-mono text-xs uppercase tracking-[0.2em] text-white/60">
                        Average across {activeQuestion.total_responses} ratings
                      </p>
                    </div>
                  ) : activeQuestion.text_responses.length > 0 ? (
                    <div className="grid gap-6 border-t border-white/15 pt-6 sm:grid-cols-2">
                      {activeQuestion.text_responses.slice(0, 4).map((tr) => (
                        <div key={tr.submission_id} className="space-y-2">
                          <p className="text-lg font-medium leading-snug text-white">
                            &ldquo;{tr.text}&rdquo;
                          </p>
                          <p className="font-mono text-xs text-white/50">— {tr.respondent}</p>
                        </div>
                      ))}
                    </div>
                  ) : activeQuestion.winners.length === 0 ? (
                    <p className="text-base text-white/60">No responses recorded yet.</p>
                  ) : (
                    <div className="space-y-8">
                      <div className="flex flex-wrap items-center gap-10">
                        {activeQuestion.winners.map((w) => (
                          <div key={w.option_id} className="flex items-center gap-6">
                            <AvatarBadge
                              name={w.label}
                              avatarUrl={w.avatar_url}
                              size="xl"
                              highlight
                            />
                            <div>
                              <p
                                className="font-mono text-xs uppercase tracking-[0.22em]"
                                style={{ color: themeMeta.accent }}
                              >
                                {activeQuestion.is_tie ? "Tied" : "Winner"} · {w.votes} votes ({w.percentage}%)
                              </p>
                              <h3 className="mt-1 font-display text-4xl font-bold tracking-tight sm:text-7xl">
                                {w.label}
                              </h3>
                            </div>
                          </div>
                        ))}
                      </div>

                      {activeQuestion.runner_up && (
                        <p className="border-t border-white/10 pt-4 font-mono text-xs text-white/55">
                          Runner-up: {activeQuestion.runner_up.label} ({activeQuestion.runner_up.percentage}%)
                        </p>
                      )}
                    </div>
                  )}
                </motion.div>
              )}
            </motion.div>
          )}

          {/* FINAL SLIDE */}
          {isFinalSlide && (
            <motion.div
              key="slide-final"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="max-w-4xl"
            >
              <p
                className="font-mono text-xs uppercase tracking-[0.24em]"
                style={{ color: themeMeta.accent }}
              >
                {data.poll.title}
              </p>
              <h1 className="mt-4 font-display text-5xl font-bold leading-tight tracking-tight sm:text-8xl">
                {config.final_headline}
              </h1>
              <p className="mt-5 max-w-xl text-base text-white/70 sm:text-xl">
                {config.final_subtext} · {data.wrapped_stats.total_submissions} ballots recorded.
              </p>
              <Button
                variant="outline"
                size="lg"
                className="mt-8 rounded-none border-white/25 bg-transparent text-white hover:bg-white/10"
                onClick={restart}
              >
                <RotateCcw className="h-4 w-4" /> Replay
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Ultra-Clean Minimal Floating Pill (Zero Cockpit Clutter) */}
      <div className="relative z-20 mx-auto flex w-full max-w-6xl items-center justify-between px-6 pb-5 sm:px-12">
        <div className="flex items-center gap-3">
          {data.preview_mode && (
            <span className="inline-flex items-center gap-1.5 border border-white/20 bg-black/40 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-white/75 backdrop-blur-md">
              <Eye className="h-3 w-3" />
              Preview
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 rounded-full border border-white/15 bg-black/50 px-2.5 py-1 text-white/80 backdrop-blur-md">
          <button
            type="button"
            onClick={goPrev}
            disabled={slideIdx === 0 || isRevealing}
            className="rounded-full p-1.5 transition hover:bg-white/10 disabled:opacity-30"
            title="Previous (←)"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="px-1.5 font-mono text-[11px] tabular-nums text-white/70">
            {slideIdx + 1}/{totalSlides}
          </span>
          <button
            type="button"
            onClick={goNext}
            disabled={isRevealing || isFinalSlide}
            className="rounded-full p-1.5 transition hover:bg-white/10 disabled:opacity-30"
            title="Next / Reveal (→)"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <span className="mx-1 h-3.5 w-px bg-white/15" />

          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="rounded-full p-1.5 transition hover:bg-white/10"
            title={paused ? "Resume (P)" : "Pause (P)"}
          >
            {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={toggleMute}
            className="rounded-full p-1.5 transition hover:bg-white/10"
            title={muted ? "Unmute (M)" : "Mute (M)"}
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="rounded-full p-1.5 transition hover:bg-white/10"
            title="Fullscreen"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
          <Link
            href="/admin"
            className="rounded-full p-1.5 transition hover:bg-white/10"
            title="Exit to Admin"
          >
            <X className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function CeremonyPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#0A0A0A]" />}>
      <CeremonyInner />
    </Suspense>
  );
}

function EditorialStat({
  label,
  value,
  suffix = "",
  accent,
}: {
  label: string;
  value: number;
  suffix?: string;
  accent?: string;
}) {
  return (
    <div>
      <p
        className="font-display text-5xl font-bold tabular-nums sm:text-7xl"
        style={accent ? { color: accent } : undefined}
      >
        <CountUp target={value} suffix={suffix} />
      </p>
      <p className="mt-2 font-mono text-xs uppercase tracking-[0.18em] text-white/55">
        {label}
      </p>
    </div>
  );
}

function EditorialRow({
  kicker,
  headline,
  detail,
  accent,
}: {
  kicker: string;
  headline: string;
  detail: string;
  accent: string;
}) {
  return (
    <div className="flex flex-col justify-between gap-2 py-6 sm:flex-row sm:items-baseline">
      <div>
        <p
          className="font-mono text-xs uppercase tracking-[0.2em]"
          style={{ color: accent }}
        >
          {kicker}
        </p>
        <h3 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">
          {headline}
        </h3>
      </div>
      <p className="text-sm text-white/65 sm:text-right sm:text-base">{detail}</p>
    </div>
  );
}
