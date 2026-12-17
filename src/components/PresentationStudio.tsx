"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Eye,
  Loader2,
  Save,
  Sparkles,
  Wand2,
  Zap,
} from "lucide-react";
import {
  BLOB_PALETTE_COLORS,
  CEREMONY_THEME_META,
  CeremonyBackdrop,
} from "@/components/CeremonyBackdrop";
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
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import {
  CEREMONY_REVEAL_STYLES,
  DEFAULT_CEREMONY_CONFIG,
  type CeremonyBlobPalette,
  type CeremonyConfig,
  type CeremonyPrankType,
  type CeremonyRevealStyle,
  type CeremonyThemePreset,
  type Poll,
  type PollQuestion,
} from "@/lib/types";

const PRANK_OPTIONS: {
  id: CeremonyPrankType;
  label: string;
  desc: string;
}[] = [
  {
    id: "dino_offline",
    label: "Chrome Dino (No Internet)",
    desc: "Cuts to the classic Chrome offline T-Rex screen before revealing.",
  },
  {
    id: "fake_winner",
    label: "Bait-and-Switch Winner",
    desc: "Announces the runner-up with confetti, then record-scratches for a recount.",
  },
  {
    id: "lag_freeze",
    label: "Lag & Buffering Freeze",
    desc: "Freezes at 98% buffering and pretends the connection dropped.",
  },
];

export function PresentationStudio({
  poll,
  questions,
  onSaved,
  onLaunchCeremony,
  onToast,
}: {
  poll: Poll;
  questions: PollQuestion[];
  onSaved: () => void;
  onLaunchCeremony: () => void;
  onToast: (title: string, description?: string) => void;
}) {
  const [draft, setDraft] = useState<CeremonyConfig>(() => ({
    ...DEFAULT_CEREMONY_CONFIG,
    ...(poll.ceremony_config ?? {}),
    question_copy: poll.ceremony_config?.question_copy ?? {},
  }));
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [studioTab, setStudioTab] = useState<"atmosphere" | "pranks" | "story">("atmosphere");

  useEffect(() => {
    setDraft({
      ...DEFAULT_CEREMONY_CONFIG,
      ...(poll.ceremony_config ?? {}),
      question_copy: poll.ceremony_config?.question_copy ?? {},
    });
  }, [poll.id, poll.ceremony_config]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/polls/${poll.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ceremony_config: draft }),
      });
      if (!res.ok) throw new Error("Failed to save presentation settings");
      onSaved();
      onToast("Presentation saved", "Look, pranks, and storytelling updated.");
    } catch (err) {
      onToast(
        "Save failed",
        err instanceof Error ? err.message : "Could not save settings."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateAi = async () => {
    setGenerating(true);
    try {
      const storedKey =
        typeof window !== "undefined"
          ? window.localStorage.getItem("kairo_groq_key") || undefined
          : undefined;

      const res = await fetch("/api/admin/ceremony/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pollId: poll.id,
          tone: draft.ai_tone,
          apiKey: storedKey,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "AI generation failed");
      }
      if (json.ceremony_config) {
        setDraft((prev) => ({
          ...prev,
          ...json.ceremony_config,
        }));
      }
      onSaved();
      onToast("AI storytelling generated", "All slide hooks and category lines updated.");
    } catch (err) {
      onToast(
        "AI generation failed",
        err instanceof Error ? err.message : "Check your Groq API key in Kairo."
      );
    } finally {
      setGenerating(false);
    }
  };

  const togglePrank = (id: CeremonyPrankType) => {
    setDraft((prev) => {
      const exists = prev.enabled_pranks.includes(id);
      return {
        ...prev,
        enabled_pranks: exists
          ? prev.enabled_pranks.filter((p) => p !== id)
          : [...prev.enabled_pranks, id],
      };
    });
  };

  const updateQuestionCopy = (
    qId: string,
    field: "intro_line" | "reveal_line" | "prank" | "reveal_style",
    value: string
  ) => {
    setDraft((prev) => ({
      ...prev,
      question_copy: {
        ...prev.question_copy,
        [qId]: {
          ...(prev.question_copy[qId] ?? {}),
          [field]: value === "" ? undefined : value,
        },
      },
    }));
  };

  const themeMeta =
    CEREMONY_THEME_META[draft.theme_preset] ?? CEREMONY_THEME_META.spotify_dark;

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-display text-xl font-semibold tracking-tight">
              Presentation Studio
            </h2>
            <Badge variant="secondary" className="text-[10px]">
              {poll.status === "open" ? "Live Preview Ready" : "Ceremony Mode"}
            </Badge>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Customize the atmosphere, noisy film grain, gradient blobs, pranks, and AI storytelling.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/ceremony?poll=${encodeURIComponent(poll.slug)}`} target="_blank">
            <Button variant="outline" size="sm">
              <Eye className="h-3.5 w-3.5" />
              Preview Presentation
            </Button>
          </Link>
          {poll.status === "closed" && (
            <Button variant="outline" size="sm" onClick={onLaunchCeremony}>
              <Zap className="h-3.5 w-3.5" />
              {poll.ceremony_unlocked ? "Unlocked for Voters" : "Unlock for Voters"}
            </Button>
          )}
          <Button size="sm" onClick={handleSave} disabled={saving}>
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            {saving ? "Saving..." : "Save Look & Story"}
          </Button>
        </div>
      </div>

      {/* Live Atmosphere Mini-Stage Preview */}
      <Card className="overflow-hidden border-border">
        <div className="relative flex min-h-[210px] flex-col justify-center overflow-hidden p-8 text-left text-white">
          <CeremonyBackdrop config={draft} />
          <div className="relative z-10 max-w-xl">
            <p
              className="font-mono text-[10px] uppercase tracking-[0.24em]"
              style={{ color: themeMeta.accent }}
            >
              {draft.opening_eyebrow || poll.title}
            </p>
            <h3 className="mt-3 font-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
              {draft.opening_headline}
            </h3>
            <p className="mt-3 border-t border-white/15 pt-3 text-xs text-white/75 sm:text-sm">
              {draft.opening_subtext}
            </p>
          </div>
        </div>
      </Card>

      <div className="inline-flex rounded-full border border-border bg-background p-1">
        {(
          [
            { id: "atmosphere", label: "Look & Atmosphere" },
            { id: "pranks", label: "Suspense & Pranks" },
            { id: "story", label: "Story & AI" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setStudioTab(t.id)}
            className={`rounded-full px-4 py-2 text-xs font-medium transition ${
              studioTab === t.id
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Look & Atmosphere */}
      {studioTab === "atmosphere" && (
        <Card className="border-border">
          <CardHeader>
            <CardTitle className="text-base">Look & Atmosphere</CardTitle>
            <CardDescription className="text-xs">
              Configure theme colors, animated gradient blobs, and noisy film grain.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Theme Preset</label>
              <Select
                value={draft.theme_preset}
                onValueChange={(v) =>
                  setDraft((d) => ({ ...d, theme_preset: v as CeremonyThemePreset }))
                }
                options={Object.entries(CEREMONY_THEME_META).map(([value, meta]) => ({
                  value,
                  label: meta.label,
                }))}
              />
            </div>

            {/* Gradient Blobs */}
            <div className="space-y-3 rounded-2xl border border-border bg-secondary/40 p-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold">Gradient Blobs</p>
                  <p className="text-[11px] text-muted-foreground">
                    Soft glowing radial blobs behind the slides.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.enable_blobs}
                  onClick={() => setDraft((d) => ({ ...d, enable_blobs: !d.enable_blobs }))}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                    draft.enable_blobs ? "border-primary bg-primary" : "border-border bg-background"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                      draft.enable_blobs
                        ? "translate-x-5.5 bg-primary-foreground"
                        : "translate-x-1 bg-muted-foreground"
                    }`}
                  />
                </button>
              </div>

              {draft.enable_blobs && (
                <div className="grid gap-3 pt-1 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-[11px] text-muted-foreground">
                      Blob Palette
                    </label>
                    <Select
                      value={draft.blob_palette}
                      onValueChange={(v) =>
                        setDraft((d) => ({
                          ...d,
                          blob_palette: v as CeremonyBlobPalette,
                        }))
                      }
                      options={Object.entries(BLOB_PALETTE_COLORS).map(
                        ([value, p]) => ({
                          value,
                          label: p.label,
                        })
                      )}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-muted-foreground">
                      Blob Intensity
                    </label>
                    <Select
                      value={draft.blob_intensity}
                      onValueChange={(v) =>
                        setDraft((d) => ({
                          ...d,
                          blob_intensity: v as CeremonyConfig["blob_intensity"],
                        }))
                      }
                      options={[
                        { value: "subtle", label: "Subtle" },
                        { value: "medium", label: "Medium" },
                        { value: "vivid", label: "Vivid" },
                      ]}
                    />
                  </div>
                  <div className="flex items-center justify-between pt-1 sm:col-span-2">
                    <span className="text-xs text-muted-foreground">Animate floating blobs</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={draft.animate_blobs}
                      onClick={() => setDraft((d) => ({ ...d, animate_blobs: !d.animate_blobs }))}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                        draft.animate_blobs ? "border-primary bg-primary" : "border-border bg-background"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                          draft.animate_blobs
                            ? "translate-x-5.5 bg-primary-foreground"
                            : "translate-x-1 bg-muted-foreground"
                        }`}
                      />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Noisy Background */}
            <div className="space-y-3 rounded-2xl border border-border bg-secondary/40 p-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold">Noisy Background (Film Grain)</p>
                  <p className="text-[11px] text-muted-foreground">
                    Adds tactile SVG noise texture over the gradient.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.enable_noise}
                  onClick={() => setDraft((d) => ({ ...d, enable_noise: !d.enable_noise }))}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                    draft.enable_noise ? "border-primary bg-primary" : "border-border bg-background"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                      draft.enable_noise
                        ? "translate-x-5.5 bg-primary-foreground"
                        : "translate-x-1 bg-muted-foreground"
                    }`}
                  />
                </button>
              </div>

              {draft.enable_noise && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Grain Opacity</span>
                    <span className="font-mono">
                      {Math.round(draft.noise_opacity * 100)}%
                    </span>
                  </div>
                  <Slider
                    min={4}
                    max={40}
                    step={2}
                    value={[Math.round(draft.noise_opacity * 100)]}
                    onValueChange={([pct]) =>
                      setDraft((d) => ({
                        ...d,
                        noise_opacity: pct / 100,
                      }))
                    }
                  />
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Suspense & Pranks */}
      {studioTab === "pranks" && (
        <Card className="border-border">
          <CardHeader>
            <CardTitle className="text-base">Suspense & Pranks</CardTitle>
            <CardDescription className="text-xs">
              Build tension and prank viewers right before revealing winners.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between rounded-2xl border border-border bg-secondary/40 p-4">
              <div>
                <p className="text-xs font-semibold">Autoplay Presentation</p>
                <p className="text-[11px] text-muted-foreground">
                  Automatically advances slides, triggers suspense, and reveals winners.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draft.autoplay}
                onClick={() => setDraft((d) => ({ ...d, autoplay: !d.autoplay }))}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                  draft.autoplay
                    ? "border-primary bg-primary"
                    : "border-border bg-muted"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full transition-transform ${
                    draft.autoplay
                      ? "translate-x-5.5 bg-primary-foreground"
                      : "translate-x-1 bg-muted-foreground"
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-border bg-secondary/40 p-4">
              <div>
                <p className="text-xs font-semibold">Enable Reveal Pranks</p>
                <p className="text-[11px] text-muted-foreground">
                  Randomly triggers fake lag, crashes, or bait-and-switches.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draft.enable_pranks}
                onClick={() => setDraft((d) => ({ ...d, enable_pranks: !d.enable_pranks }))}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                  draft.enable_pranks ? "border-primary bg-primary" : "border-border bg-background"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                    draft.enable_pranks
                      ? "translate-x-5.5 bg-primary-foreground"
                      : "translate-x-1 bg-muted-foreground"
                  }`}
                />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Prank Frequency</label>
                <Select
                  value={draft.prank_intensity}
                  onValueChange={(v) =>
                    setDraft((d) => ({
                      ...d,
                      prank_intensity: v as CeremonyConfig["prank_intensity"],
                    }))
                  }
                  options={[
                    { value: "subtle", label: "Subtle (Rare)" },
                    { value: "balanced", label: "Balanced (Recommended)" },
                    { value: "chaotic", label: "Chaotic (Almost Every Slide)" },
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Reveal Animation</label>
                <Select
                  value={draft.reveal_style}
                  onValueChange={(v) =>
                    setDraft((d) => ({
                      ...d,
                      reveal_style: v as CeremonyRevealStyle,
                    }))
                  }
                  options={[
                    { value: "auto", label: "Auto (Cycles Through All 12)" },
                    ...CEREMONY_REVEAL_STYLES.map((s) => ({
                      value: s.id,
                      label: s.label,
                    })),
                  ]}
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium">Active Pranks</label>
              <div className="grid gap-2 sm:grid-cols-2">
                {PRANK_OPTIONS.map((p) => {
                  const checked = draft.enabled_pranks.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => togglePrank(p.id)}
                      className={`flex items-start justify-between gap-3 rounded-2xl border p-3.5 text-left transition ${
                        checked
                          ? "border-primary/50 bg-secondary/70"
                          : "border-border bg-secondary/20 opacity-70 hover:opacity-100"
                      }`}
                    >
                      <div>
                        <p className="text-xs font-medium">{p.label}</p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">{p.desc}</p>
                      </div>
                      <span
                        className={`mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                          checked ? "border-primary bg-primary" : "border-border bg-background"
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full transition-transform ${
                            checked
                              ? "translate-x-4.5 bg-primary-foreground"
                              : "translate-x-0.5 bg-muted-foreground"
                          }`}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* AI Storyteller & Phrasing */}
      {studioTab === "story" && (
      <Card className="border-border">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Wand2 className="h-4 w-4" />
                AI Storyteller & Phrasing
              </CardTitle>
              <CardDescription className="text-xs">
                Uses your poll&apos;s live context, margins, and winners to write Spotify-style narration.
              </CardDescription>
            </div>
            <Button
              size="sm"
              onClick={handleGenerateAi}
              disabled={generating}
            >
              {generating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {generating ? "Writing Story..." : "Generate with AI"}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Tone & Direction</label>
            <Input
              value={draft.ai_tone}
              onChange={(e) =>
                setDraft((d) => ({ ...d, ai_tone: e.target.value }))
              }
              placeholder="e.g. Spotify Wrapped meets Oscars, funny, dramatic, light roasting..."
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Opening Eyebrow</label>
              <Input
                value={draft.opening_eyebrow}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, opening_eyebrow: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Opening Headline</label>
              <Input
                value={draft.opening_headline}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, opening_headline: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium">Opening Subtext</label>
              <Input
                value={draft.opening_subtext}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, opening_subtext: e.target.value }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Numbers Slide Headline</label>
              <Input
                value={draft.numbers_headline}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, numbers_headline: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Highlights Slide Headline</label>
              <Input
                value={draft.highlights_headline}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, highlights_headline: e.target.value }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Finale Headline</label>
              <Input
                value={draft.final_headline}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, final_headline: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Finale Subtext</label>
              <Input
                value={draft.final_subtext}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, final_subtext: e.target.value }))
                }
              />
            </div>
          </div>

          {questions.length > 0 && (
            <div className="space-y-3 pt-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Per-Category Storytelling
              </p>
              <div className="space-y-3">
                {questions.map((q, idx) => {
                  const copy = draft.question_copy[q.id] ?? {};
                  return (
                    <div
                      key={q.id}
                      className="space-y-2.5 rounded-xl border border-border bg-secondary/30 p-3.5"
                    >
                      <p className="text-xs font-semibold">
                        {idx + 1}. {q.title}
                      </p>
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <div className="space-y-1">
                          <label className="text-[11px] text-muted-foreground">
                            Prank on This Question
                          </label>
                          <Select
                            value={copy.prank ?? ""}
                            onValueChange={(v) => updateQuestionCopy(q.id, "prank", v)}
                            options={[
                              { value: "", label: "Auto (Surprise)" },
                              { value: "none", label: "No Prank (Clean)" },
                              { value: "dino_offline", label: "Chrome Dino (No Internet)" },
                              { value: "fake_winner", label: "Bait-and-Switch Winner" },
                              { value: "lag_freeze", label: "Lag & Buffering Freeze" },
                            ]}
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] text-muted-foreground">
                            Reveal Animation
                          </label>
                          <Select
                            value={copy.reveal_style ?? ""}
                            onValueChange={(v) =>
                              updateQuestionCopy(q.id, "reveal_style", v)
                            }
                            options={[
                              { value: "", label: "Use Default" },
                              ...CEREMONY_REVEAL_STYLES.map((s) => ({
                                value: s.id,
                                label: s.label,
                              })),
                            ]}
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] text-muted-foreground">
                            Before Reveal (Suspense Setup)
                          </label>
                          <Input
                            value={copy.intro_line ?? ""}
                            onChange={(e) =>
                              updateQuestionCopy(q.id, "intro_line", e.target.value)
                            }
                            placeholder="e.g. This one was way closer than expected..."
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] text-muted-foreground">
                            After Reveal (Reaction)
                          </label>
                          <Input
                            value={copy.reveal_line ?? ""}
                            onChange={(e) =>
                              updateQuestionCopy(q.id, "reveal_line", e.target.value)
                            }
                            placeholder="e.g. Uncontested. Absolute dominance."
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      )}
    </div>
  );
}
