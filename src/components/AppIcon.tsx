"use client";

import React from "react";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

interface AppIconProps {
  icon: IconSvgElement;
  size?: number;
  strokeWidth?: number;
  className?: string;
  animateOnHover?: boolean;
  spin?: boolean;
}

export function AppIcon({
  icon,
  size = 16,
  strokeWidth = 1.75,
  className,
  animateOnHover = true,
  spin = false,
}: AppIconProps) {
  return (
    <motion.span
      className={cn("inline-flex shrink-0 items-center justify-center", className)}
      whileHover={animateOnHover ? { scale: 1.12, rotate: -3 } : undefined}
      whileTap={animateOnHover ? { scale: 0.92 } : undefined}
      animate={spin ? { rotate: 360 } : undefined}
      transition={
        spin
          ? { repeat: Infinity, duration: 2, ease: "linear" }
          : { type: "spring", stiffness: 420, damping: 22 }
      }
    >
      <HugeiconsIcon icon={icon} size={size} strokeWidth={strokeWidth} color="currentColor" />
    </motion.span>
  );
}
