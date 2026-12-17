"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { AvatarBadge } from "@/components/AvatarBadge";
import { soundEngine } from "@/lib/sound";
import type { CeremonyRevealStyle, OptionResult } from "@/lib/types";

export type ActiveRevealStyle = Exclude<CeremonyRevealStyle, "auto">;

interface RevealProps {
  options: OptionResult[];
  winner: OptionResult;
  accent: string;
  onComplete: () => void;
}

export function WinnerRevealStage({
  style,
  options,
  winner,
  accent,
  onComplete,
}: RevealProps & { style: ActiveRevealStyle }) {
  switch (style) {
    case "slot_machine":
      return <SlotMachineReveal options={options} winner={winner} accent={accent} onComplete={onComplete} />;
    case "spotlight_shuffle":
      return <SpotlightShuffleReveal options={options} winner={winner} accent={accent} onComplete={onComplete} />;
    case "elimination_knockout":
      return <EliminationKnockoutReveal options={options} winner={winner} accent={accent} onComplete={onComplete} />;
    case "bar_race":
      return <BarRaceReveal options={options} winner={winner} accent={accent} onComplete={onComplete} />;
    case "flip_card":
      return <FlipCardReveal options={options} winner={winner} accent={accent} onComplete={onComplete} />;
    case "curtain_split":
      return <CurtainSplitReveal options={options} winner={winner} accent={accent} onComplete={onComplete} />;
    case "radar_lock":
      return <RadarLockReveal options={options} winner={winner} accent={accent} onComplete={onComplete} />;
    case "glitch_decode":
      return <GlitchDecodeReveal options={options} winner={winner} accent={accent} onComplete={onComplete} />;
    case "typewriter_dossier":
      return <TypewriterDossierReveal options={options} winner={winner} accent={accent} onComplete={onComplete} />;
    case "scratch_off":
      return <ScratchOffReveal options={options} winner={winner} accent={accent} onComplete={onComplete} />;
    case "vinyl_spin":
      return <VinylSpinReveal options={options} winner={winner} accent={accent} onComplete={onComplete} />;
    case "zoom_slam":
      return <ZoomSlamReveal options={options} winner={winner} accent={accent} onComplete={onComplete} />;
  }
}

/* 1. 3-REEL ARCADE SLOT MACHINE */
export function SlotMachineReveal({ options, winner, accent, onComplete }: RevealProps) {
  const pool = options.length > 0 ? options : [winner];
  const winnerIdx = Math.max(0, pool.findIndex((o) => o.option_id === winner.option_id));
  const [indices, setIndices] = useState<[number, number, number]>([
    0,
    pool.length > 1 ? 1 : 0,
    pool.length > 2 ? 2 : 0,
  ]);
  const [locked, setLocked] = useState<[boolean, boolean, boolean]>([false, false, false]);
  const doneRef = useRef(false);

  useEffect(() => {
    const interval = window.setInterval(() => {
      soundEngine.playSlotTick();
      setIndices((prev) => [
        locked[0] ? winnerIdx : (prev[0] + 1) % pool.length,
        locked[1] ? winnerIdx : (prev[1] + 1) % pool.length,
        locked[2] ? winnerIdx : (prev[2] + 1) % pool.length,
      ]);
    }, 95);
    return () => window.clearInterval(interval);
  }, [locked, pool.length, winnerIdx]);

  useEffect(() => {
    const t1 = window.setTimeout(() => {
      setLocked([true, false, false]);
      setIndices((p) => [winnerIdx, p[1], p[2]]);
      soundEngine.playSlotLock();
    }, 1000);
    const t2 = window.setTimeout(() => {
      setLocked([true, true, false]);
      setIndices((p) => [winnerIdx, winnerIdx, p[2]]);
      soundEngine.playSlotLock();
    }, 1850);
    const t3 = window.setTimeout(() => {
      setLocked([true, true, true]);
      setIndices([winnerIdx, winnerIdx, winnerIdx]);
      soundEngine.playSlotLock();
      if (!doneRef.current) {
        doneRef.current = true;
        window.setTimeout(onComplete, 420);
      }
    }, 2950);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [winnerIdx, onComplete]);

  return (
    <div className="mt-8 space-y-5">
      <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-white/50">
        Match 3 to lock the winner
      </p>
      <div className="grid grid-cols-3 gap-3 sm:gap-5">
        {[0, 1, 2].map((reelIdx) => {
          const item = pool[indices[reelIdx]] ?? winner;
          const isLocked = locked[reelIdx];
          return (
            <div
              key={reelIdx}
              className="flex flex-col items-center justify-center border px-3 py-8 transition-all duration-300 sm:px-6 sm:py-10"
              style={{
                borderColor: isLocked ? accent : "rgba(255,255,255,0.14)",
                backgroundColor: isLocked ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.02)",
              }}
            >
              <motion.div
                key={`${reelIdx}-${item.option_id}`}
                initial={{ y: isLocked ? -8 : -16, opacity: 0.4 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: isLocked ? 0.18 : 0.08 }}
                className="flex flex-col items-center text-center"
              >
                <AvatarBadge name={item.label} avatarUrl={item.avatar_url} size="lg" highlight={isLocked} />
                <p className="mt-4 line-clamp-1 font-display text-base font-bold tracking-tight sm:text-xl">
                  {item.label}
                </p>
              </motion.div>
              <span
                className="mt-3 font-mono text-[10px] uppercase tracking-[0.2em]"
                style={{ color: isLocked ? accent : "rgba(255,255,255,0.3)" }}
              >
                {isLocked ? "Locked" : "Spinning"}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* 2. SPOTLIGHT NAME SHUFFLE */
export function SpotlightShuffleReveal({ options, winner, accent, onComplete }: RevealProps) {
  const pool = options.length > 0 ? options : [winner];
  const winnerIdx = Math.max(0, pool.findIndex((o) => o.option_id === winner.option_id));
  const [activeIdx, setActiveIdx] = useState(0);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    if (pool.length <= 1) {
      const t = window.setTimeout(() => {
        setLocked(true);
        soundEngine.playSlotLock();
        onComplete();
      }, 900);
      return () => window.clearTimeout(t);
    }

    const steps = 16;
    const sequence: number[] = [];
    for (let i = 0; i < steps - 1; i++) sequence.push((i * 3 + 1) % pool.length);
    if (sequence[sequence.length - 1] === winnerIdx) {
      sequence[sequence.length - 1] = (winnerIdx + 1) % pool.length;
    }
    sequence.push(winnerIdx);

    let elapsed = 0;
    const timers: number[] = [];
    sequence.forEach((targetIdx, step) => {
      const progress = step / (sequence.length - 1);
      elapsed += 75 + Math.round(Math.pow(progress, 2.2) * 300);
      const id = window.setTimeout(() => {
        setActiveIdx(targetIdx);
        if (step === sequence.length - 1) {
          setLocked(true);
          soundEngine.playSlotLock();
          timers.push(window.setTimeout(onComplete, 450));
        } else {
          soundEngine.playSlotTick();
        }
      }, elapsed);
      timers.push(id);
    });
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [pool.length, winnerIdx, onComplete]);

  return (
    <div className="mt-8 space-y-5">
      <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-white/50">
        {locked ? "Spotlight locked" : "Shuffling spotlight…"}
      </p>
      <div className="flex flex-wrap gap-3 sm:gap-4">
        {pool.map((opt, idx) => {
          const isActive = idx === activeIdx;
          return (
            <motion.div
              key={opt.option_id}
              animate={{ scale: isActive ? 1.04 : 0.98, opacity: locked && !isActive ? 0.22 : isActive ? 1 : 0.48 }}
              transition={{ duration: 0.12 }}
              className="flex items-center gap-3 border px-4 py-3"
              style={{
                borderColor: isActive ? accent : "rgba(255,255,255,0.12)",
                backgroundColor: isActive ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.02)",
                boxShadow: isActive ? `0 0 28px -8px ${accent}` : "none",
              }}
            >
              <AvatarBadge name={opt.label} avatarUrl={opt.avatar_url} size="sm" highlight={isActive} />
              <span className="font-display text-base font-semibold sm:text-lg">{opt.label}</span>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

/* 3. KNOCKOUT ELIMINATION */
function EliminationKnockoutReveal({ options, winner, accent, onComplete }: RevealProps) {
  const pool = options.length > 0 ? options : [winner];
  const losers = pool.filter((o) => o.option_id !== winner.option_id);
  const [eliminated, setEliminated] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const timers: number[] = [];
    const stepMs = losers.length > 0 ? Math.max(320, Math.min(620, 2200 / losers.length)) : 600;
    losers.forEach((l, idx) => {
      const id = window.setTimeout(() => {
        soundEngine.playSlotTick();
        setEliminated((prev) => ({ ...prev, [l.option_id]: true }));
      }, 450 + idx * stepMs);
      timers.push(id);
    });
    const doneId = window.setTimeout(() => {
      soundEngine.playSlotLock();
      onComplete();
    }, 650 + losers.length * stepMs + 450);
    timers.push(doneId);
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [losers, onComplete]);

  return (
    <div className="mt-8 space-y-5">
      <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-white/50">
        Last one standing
      </p>
      <div className="flex flex-wrap gap-3 sm:gap-4">
        {pool.map((opt) => {
          const isOut = Boolean(eliminated[opt.option_id]);
          return (
            <motion.div
              key={opt.option_id}
              animate={{ opacity: isOut ? 0.18 : 1, scale: isOut ? 0.94 : 1 }}
              transition={{ duration: 0.2 }}
              className="flex items-center gap-3 border px-4 py-3"
              style={{
                borderColor: !isOut && Object.keys(eliminated).length === losers.length ? accent : "rgba(255,255,255,0.14)",
              }}
            >
              <AvatarBadge name={opt.label} avatarUrl={opt.avatar_url} size="sm" />
              <span className={`font-display text-base font-semibold sm:text-lg ${isOut ? "line-through" : ""}`}>
                {opt.label}
              </span>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

/* 4. LIVE TALLY BAR RACE */
function BarRaceReveal({ options, winner, accent, onComplete }: RevealProps) {
  const pool = (options.length > 0 ? options : [winner]).slice(0, 5);
  const [go, setGo] = useState(false);

  useEffect(() => {
    const t1 = window.setTimeout(() => {
      setGo(true);
      soundEngine.playSlotTick();
    }, 220);
    const t2 = window.setTimeout(() => {
      soundEngine.playSlotLock();
      onComplete();
    }, 2500);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [onComplete]);

  return (
    <div className="mt-8 max-w-2xl space-y-4">
      <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-white/50">
        Counting the ballots
      </p>
      {pool.map((opt) => {
        const isWinner = opt.option_id === winner.option_id;
        return (
          <div key={opt.option_id} className="space-y-1.5">
            <div className="flex justify-between font-mono text-xs">
              <span className={isWinner ? "font-bold text-white" : "text-white/65"}>{opt.label}</span>
              <span className="tabular-nums text-white/50">{go ? `${opt.percentage}%` : "0%"}</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden bg-white/10">
              <motion.div
                initial={{ width: "0%" }}
                animate={{ width: go ? `${Math.max(6, opt.percentage)}%` : "0%" }}
                transition={{ duration: isWinner ? 1.9 : 1.5, ease: [0.16, 1, 0.3, 1] }}
                className="h-full"
                style={{ backgroundColor: isWinner ? accent : "rgba(255,255,255,0.35)" }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* 5. 3D CARD FLIP */
function FlipCardReveal({ winner, accent, onComplete }: RevealProps) {
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    soundEngine.playHeartbeat();
    const t1 = window.setTimeout(() => {
      setFlipped(true);
      soundEngine.playSlotLock();
    }, 1250);
    const t2 = window.setTimeout(onComplete, 2500);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [onComplete]);

  return (
    <div className="mt-8 flex justify-start [perspective:1200px]">
      <motion.div
        animate={{ rotateY: flipped ? 180 : 0 }}
        transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
        className="relative h-48 w-full max-w-md [transform-style:preserve-3d]"
      >
        <div className="absolute inset-0 flex flex-col justify-between border border-white/25 bg-white/[0.04] p-7 [backface-visibility:hidden]">
          <span className="font-mono text-[10px] uppercase tracking-[0.28em] text-white/45">
            Sealed Envelope
          </span>
          <p className="font-display text-3xl font-bold tracking-tight">And the winner is…</p>
        </div>
        <div
          className="absolute inset-0 flex items-center gap-5 border bg-black/80 p-7 [backface-visibility:hidden] [transform:rotateY(180deg)]"
          style={{ borderColor: accent }}
        >
          <AvatarBadge name={winner.label} avatarUrl={winner.avatar_url} size="lg" highlight />
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.24em]" style={{ color: accent }}>
              Winner
            </p>
            <p className="mt-1 font-display text-3xl font-bold">{winner.label}</p>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

/* 6. STAGE CURTAIN SPLIT */
function CurtainSplitReveal({ winner, accent, onComplete }: RevealProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    soundEngine.playDrumroll();
    const t1 = window.setTimeout(() => {
      setOpen(true);
      soundEngine.playSlotLock();
    }, 950);
    const t2 = window.setTimeout(onComplete, 2300);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [onComplete]);

  return (
    <div className="relative mt-8 h-48 w-full max-w-xl overflow-hidden border border-white/15">
      <div className="flex h-full items-center gap-6 px-8">
        <AvatarBadge name={winner.label} avatarUrl={winner.avatar_url} size="lg" highlight />
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.24em]" style={{ color: accent }}>
            Winner
          </p>
          <p className="mt-1 font-display text-4xl font-bold tracking-tight">{winner.label}</p>
        </div>
      </div>
      <motion.div
        animate={{ x: open ? "-100%" : "0%" }}
        transition={{ duration: 0.9, ease: [0.76, 0, 0.24, 1] }}
        className="absolute inset-y-0 left-0 w-1/2 border-r border-white/20 bg-[#0A0A0A]"
      />
      <motion.div
        animate={{ x: open ? "100%" : "0%" }}
        transition={{ duration: 0.9, ease: [0.76, 0, 0.24, 1] }}
        className="absolute inset-y-0 right-0 w-1/2 border-l border-white/20 bg-[#0A0A0A]"
      />
    </div>
  );
}

/* 7. TARGET RADAR LOCK-ON */
function RadarLockReveal({ options, winner, accent, onComplete }: RevealProps) {
  const pool = options.length > 0 ? options : [winner];
  const winnerIdx = Math.max(0, pool.findIndex((o) => o.option_id === winner.option_id));
  const [scanIdx, setScanIdx] = useState(0);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    let step = 0;
    const iv = window.setInterval(() => {
      step += 1;
      soundEngine.playSlotTick();
      setScanIdx(step % pool.length);
    }, 150);

    const t1 = window.setTimeout(() => {
      window.clearInterval(iv);
      setScanIdx(winnerIdx);
      setLocked(true);
      soundEngine.playSlotLock();
    }, 1800);

    const t2 = window.setTimeout(onComplete, 2600);
    return () => {
      window.clearInterval(iv);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [pool.length, winnerIdx, onComplete]);

  return (
    <div className="mt-8 space-y-5">
      <p className="font-mono text-[11px] uppercase tracking-[0.24em]" style={{ color: locked ? accent : "rgba(255,255,255,0.5)" }}>
        {locked ? "Target Acquired" : "Scanning contenders…"}
      </p>
      <div className="flex flex-wrap gap-4">
        {pool.map((opt, i) => {
          const isTarget = i === scanIdx;
          return (
            <div
              key={opt.option_id}
              className="relative border px-5 py-3 transition-all"
              style={{
                borderColor: isTarget ? accent : "rgba(255,255,255,0.12)",
                opacity: locked && !isTarget ? 0.2 : 1,
              }}
            >
              {isTarget && (
                <span className="absolute -right-1.5 -top-1.5 h-3 w-3 border-r-2 border-t-2" style={{ borderColor: accent }} />
              )}
              {isTarget && (
                <span className="absolute -bottom-1.5 -left-1.5 h-3 w-3 border-b-2 border-l-2" style={{ borderColor: accent }} />
              )}
              <span className="font-display text-lg font-semibold">{opt.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* 8. SIGNAL CIPHER DECODE */
function GlitchDecodeReveal({ winner, accent, onComplete }: RevealProps) {
  const target = winner.label;
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#@$%&*";
  const [display, setDisplay] = useState(() => target.replace(/\S/g, "#"));

  useEffect(() => {
    let resolved = 0;
    const iv = window.setInterval(() => {
      soundEngine.playSlotTick();
      const next = target
        .split("")
        .map((ch, idx) => {
          if (ch === " ") return " ";
          if (idx < resolved) return ch;
          return chars[Math.floor(Math.random() * chars.length)];
        })
        .join("");
      setDisplay(next);
    }, 65);

    const stepIv = window.setInterval(() => {
      resolved += 1;
      if (resolved > target.length) {
        window.clearInterval(iv);
        window.clearInterval(stepIv);
        setDisplay(target);
        soundEngine.playSlotLock();
        window.setTimeout(onComplete, 450);
      }
    }, Math.max(90, Math.min(200, 1900 / Math.max(1, target.length))));

    return () => {
      window.clearInterval(iv);
      window.clearInterval(stepIv);
    };
  }, [target, onComplete]);

  return (
    <div className="mt-10 space-y-3">
      <p className="font-mono text-[11px] uppercase tracking-[0.24em]" style={{ color: accent }}>
        Decrypting Result
      </p>
      <p className="font-mono text-4xl font-bold tracking-tight sm:text-6xl">{display}</p>
    </div>
  );
}

/* 9. CLASSIFIED DOSSIER TYPEWRITER */
function TypewriterDossierReveal({ winner, accent, onComplete }: RevealProps) {
  const [unredacted, setUnredacted] = useState(false);

  useEffect(() => {
    soundEngine.playHeartbeat();
    const t1 = window.setTimeout(() => {
      setUnredacted(true);
      soundEngine.playSlotLock();
    }, 1350);
    const t2 = window.setTimeout(onComplete, 2500);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [onComplete]);

  return (
    <div className="mt-8 max-w-xl space-y-4 border border-white/15 bg-white/[0.02] p-7">
      <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.25em] text-white/45">
        <span>File #00-WIN</span>
        <span style={{ color: unredacted ? accent : undefined }}>
          {unredacted ? "Declassified" : "Classified"}
        </span>
      </div>
      <div className="pt-2">
        {!unredacted ? (
          <div className="inline-block bg-white px-4 py-2 font-mono text-2xl font-bold text-white sm:text-4xl">
            {winner.label}
          </div>
        ) : (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="font-display text-4xl font-bold tracking-tight sm:text-5xl"
          >
            {winner.label}
          </motion.p>
        )}
      </div>
    </div>
  );
}

/* 10. FOIL SCRATCH-OFF WIPE */
function ScratchOffReveal({ winner, accent, onComplete }: RevealProps) {
  const [wiped, setWiped] = useState(false);

  useEffect(() => {
    const t1 = window.setTimeout(() => {
      setWiped(true);
      soundEngine.playSlotLock();
    }, 1000);
    const t2 = window.setTimeout(onComplete, 2350);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [onComplete]);

  return (
    <div className="relative mt-8 h-40 w-full max-w-lg overflow-hidden border border-white/20">
      <div className="flex h-full items-center gap-5 px-7">
        <AvatarBadge name={winner.label} avatarUrl={winner.avatar_url} size="lg" highlight />
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.24em]" style={{ color: accent }}>
            Uncovered
          </p>
          <p className="mt-1 font-display text-3xl font-bold sm:text-4xl">{winner.label}</p>
        </div>
      </div>
      <motion.div
        initial={{ clipPath: "inset(0 0 0 0)" }}
        animate={{ clipPath: wiped ? "inset(0 0 0 100%)" : "inset(0 0 0 0)" }}
        transition={{ duration: 1.0, ease: [0.65, 0, 0.35, 1] }}
        className="absolute inset-0 flex items-center justify-center bg-gradient-to-r from-zinc-700 via-zinc-400 to-zinc-700"
      >
        <span className="font-mono text-xs font-bold uppercase tracking-[0.3em] text-black/70">
          Scratching…
        </span>
      </motion.div>
    </div>
  );
}

/* 11. TURNTABLE SPIN-DOWN */
function VinylSpinReveal({ winner, accent, onComplete }: RevealProps) {
  const [stopped, setStopped] = useState(false);

  useEffect(() => {
    soundEngine.playDrumroll();
    const t1 = window.setTimeout(() => {
      setStopped(true);
      soundEngine.playSlotLock();
    }, 1500);
    const t2 = window.setTimeout(onComplete, 2500);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [onComplete]);

  return (
    <div className="mt-8 flex items-center gap-7">
      <motion.div
        animate={{ rotate: stopped ? 720 : 360 }}
        transition={
          stopped
            ? { duration: 0.7, ease: "easeOut" }
            : { duration: 0.65, repeat: Infinity, ease: "linear" }
        }
        className="relative flex h-36 w-36 shrink-0 items-center justify-center rounded-full border-2 border-white/20 bg-zinc-950"
      >
        <div className="h-24 w-24 rounded-full border border-white/10" />
        <div
          className="absolute flex h-14 w-14 items-center justify-center rounded-full border"
          style={{ borderColor: accent }}
        >
          <div className="h-2.5 w-2.5 rounded-full bg-white" />
        </div>
      </motion.div>
      <div>
        <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-white/50">
          {stopped ? "Needle dropped" : "Spinning up…"}
        </p>
        {stopped && (
          <motion.p
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            className="mt-2 font-display text-4xl font-bold tracking-tight sm:text-5xl"
          >
            {winner.label}
          </motion.p>
        )}
      </div>
    </div>
  );
}

/* 12. KINETIC ZOOM SLAM */
function ZoomSlamReveal({ winner, accent, onComplete }: RevealProps) {
  const [slammed, setSlammed] = useState(false);

  useEffect(() => {
    soundEngine.playHeartbeat();
    const t1 = window.setTimeout(() => {
      setSlammed(true);
      soundEngine.playSlotLock();
    }, 900);
    const t2 = window.setTimeout(onComplete, 2100);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [onComplete]);

  return (
    <div className="mt-10 min-h-[120px]">
      {!slammed ? (
        <p className="font-mono text-xs uppercase tracking-[0.26em] text-white/45">
          Brace yourself…
        </p>
      ) : (
        <motion.div
          initial={{ scale: 2.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 320, damping: 22 }}
          className="origin-left"
        >
          <p className="font-mono text-xs uppercase tracking-[0.24em]" style={{ color: accent }}>
            Winner
          </p>
          <p className="mt-1 font-display text-5xl font-bold tracking-tight sm:text-7xl">
            {winner.label}
          </p>
        </motion.div>
      )}
    </div>
  );
}
