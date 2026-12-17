"use client";

import React, { useId } from "react";
import { motion } from "framer-motion";
import type {
  CeremonyBlobPalette,
  CeremonyConfig,
  CeremonyThemePreset,
} from "@/lib/types";

export const CEREMONY_THEME_META: Record<
  CeremonyThemePreset,
  {
    label: string;
    bg: string;
    accent: string;
    surface: string;
    confetti: string[];
  }
> = {
  spotify_dark: {
    label: "Spotify Dark",
    bg: "#09090B",
    accent: "#1DB954",
    surface: "rgba(255,255,255,0.06)",
    confetti: ["#1DB954", "#1ED760", "#FFFFFF", "#A1A1AA"],
  },
  midnight_indigo: {
    label: "Midnight Indigo",
    bg: "#070B19",
    accent: "#818CF8",
    surface: "rgba(129,140,248,0.08)",
    confetti: ["#818CF8", "#C084FC", "#38BDF8", "#FFFFFF"],
  },
  warm_ember: {
    label: "Warm Ember",
    bg: "#120907",
    accent: "#FB923C",
    surface: "rgba(251,146,60,0.08)",
    confetti: ["#FB923C", "#FACC15", "#F43F5E", "#FFFFFF"],
  },
  emerald_pulse: {
    label: "Emerald Pulse",
    bg: "#04120E",
    accent: "#34D399",
    surface: "rgba(52,211,153,0.08)",
    confetti: ["#34D399", "#2DD4BF", "#A7F3D0", "#FFFFFF"],
  },
  rose_velvet: {
    label: "Rose Velvet",
    bg: "#13070D",
    accent: "#FB7185",
    surface: "rgba(251,113,133,0.08)",
    confetti: ["#FB7185", "#E879F9", "#FDA4AF", "#FFFFFF"],
  },
  monochrome: {
    label: "Monochrome Editorial",
    bg: "#0A0A0A",
    accent: "#FFFFFF",
    surface: "rgba(255,255,255,0.06)",
    confetti: ["#FFFFFF", "#D4D4D8", "#71717A", "#27272A"],
  },
};

export const BLOB_PALETTE_COLORS: Record<
  CeremonyBlobPalette,
  { label: string; colors: [string, string, string] }
> = {
  spotify: {
    label: "Spotify Neon",
    colors: ["#1DB954", "#8B5CF6", "#EC4899"],
  },
  aurora: {
    label: "Northern Aurora",
    colors: ["#06B6D4", "#34D399", "#6366F1"],
  },
  sunset: {
    label: "Golden Sunset",
    colors: ["#F97316", "#EC4899", "#EAB308"],
  },
  cyber: {
    label: "Cyber Pulse",
    colors: ["#3B82F6", "#D946EF", "#22D3EE"],
  },
  monochrome: {
    label: "Silver Mist",
    colors: ["#FFFFFF", "#71717A", "#D4D4D8"],
  },
};

const INTENSITY_OPACITY: Record<CeremonyConfig["blob_intensity"], number> = {
  subtle: 0.22,
  medium: 0.38,
  vivid: 0.58,
};

export function CeremonyBackdrop({
  config,
  className = "",
}: {
  config: CeremonyConfig;
  className?: string;
}) {
  const filterId = useId().replace(/:/g, "");
  const theme = CEREMONY_THEME_META[config.theme_preset] ?? CEREMONY_THEME_META.spotify_dark;
  const palette = BLOB_PALETTE_COLORS[config.blob_palette] ?? BLOB_PALETTE_COLORS.spotify;
  const blobOpacity = INTENSITY_OPACITY[config.blob_intensity] ?? 0.38;

  return (
    <div
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
      style={{ backgroundColor: theme.bg }}
      aria-hidden="true"
    >
      {/* Gradient Blobs */}
      {config.enable_blobs && (
        <div
          className="absolute inset-0 transition-opacity duration-700"
          style={{ opacity: blobOpacity }}
        >
          <motion.div
            animate={
              config.animate_blobs
                ? {
                    x: [0, 48, -32, 0],
                    y: [0, -36, 28, 0],
                    scale: [1, 1.12, 0.94, 1],
                  }
                : undefined
            }
            transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
            className="absolute -left-[12%] -top-[18%] h-[58%] w-[58%] rounded-full blur-[110px]"
            style={{
              background: `radial-gradient(circle, ${palette.colors[0]} 0%, transparent 72%)`,
            }}
          />
          <motion.div
            animate={
              config.animate_blobs
                ? {
                    x: [0, -54, 24, 0],
                    y: [0, 40, -24, 0],
                    scale: [1, 0.92, 1.14, 1],
                  }
                : undefined
            }
            transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
            className="absolute -right-[10%] top-[12%] h-[54%] w-[54%] rounded-full blur-[120px]"
            style={{
              background: `radial-gradient(circle, ${palette.colors[1]} 0%, transparent 72%)`,
            }}
          />
          <motion.div
            animate={
              config.animate_blobs
                ? {
                    x: [0, 32, -44, 0],
                    y: [0, 26, -34, 0],
                    scale: [1, 1.08, 0.95, 1],
                  }
                : undefined
            }
            transition={{ duration: 25, repeat: Infinity, ease: "easeInOut" }}
            className="absolute -bottom-[20%] left-[22%] h-[56%] w-[56%] rounded-full blur-[130px]"
            style={{
              background: `radial-gradient(circle, ${palette.colors[2]} 0%, transparent 72%)`,
            }}
          />
        </div>
      )}

      {/* Subtle Vignette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at center, transparent 35%, rgba(0,0,0,0.55) 100%)",
        }}
      />

      {/* Film Grain / Noise Overlay */}
      {config.enable_noise && config.noise_opacity > 0 && (
        <svg
          className="absolute inset-0 h-full w-full mix-blend-overlay"
          style={{ opacity: Math.min(0.45, Math.max(0, config.noise_opacity)) }}
        >
          <filter id={filterId}>
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.8"
              numOctaves="3"
              stitchTiles="stitch"
            />
          </filter>
          <rect width="100%" height="100%" filter={`url(#${filterId})`} />
        </svg>
      )}
    </div>
  );
}
