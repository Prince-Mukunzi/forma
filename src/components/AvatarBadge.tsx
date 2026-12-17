"use client";

import React from "react";

interface AvatarBadgeProps {
  name: string;
  avatarUrl?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  highlight?: boolean;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const SIZE_CLASSES = {
  sm: "w-9 h-9 text-xs",
  md: "w-11 h-11 text-xs",
  lg: "w-14 h-14 text-base",
  xl: "w-28 h-28 text-3xl",
};

export function AvatarBadge({
  name,
  avatarUrl,
  size = "md",
  highlight = false,
}: AvatarBadgeProps) {
  const sizeCls = SIZE_CLASSES[size];

  if (avatarUrl) {
    return (
      <div
        className={`${sizeCls} relative shrink-0 overflow-hidden rounded-full border ${
          highlight ? "border-white" : "border-white/15"
        }`}
      >
        <img
          src={avatarUrl}
          alt={name}
          className="h-full w-full object-cover grayscale"
          loading="lazy"
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeCls} relative flex shrink-0 items-center justify-center rounded-full font-mono font-medium tracking-wider transition-colors ${
        highlight
          ? "bg-primary text-primary-foreground"
          : "bg-secondary text-secondary-foreground border border-border"
      }`}
    >
      {getInitials(name)}
    </div>
  );
}
