"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Moon02Icon, Sun01Icon } from "@hugeicons/core-free-icons";
import { AppIcon } from "@/components/AppIcon";
import { Button } from "@/components/ui/button";

export function ThemeToggle({ className }: { className?: string }) {
  const [isDark, setIsDark] = useState(true);

  useEffect(() => {
    const saved = window.localStorage.getItem("pulse_theme");
    const root = document.documentElement;
    if (saved === "light") {
      root.classList.remove("dark");
      setIsDark(false);
    } else {
      root.classList.add("dark");
      setIsDark(true);
    }
  }, []);

  const toggle = useCallback(() => {
    const root = document.documentElement;
    setIsDark((prev) => {
      const nextDark = !prev;
      if (nextDark) {
        root.classList.add("dark");
        window.localStorage.setItem("pulse_theme", "dark");
      } else {
        root.classList.remove("dark");
        window.localStorage.setItem("pulse_theme", "light");
      }
      return nextDark;
    });
  }, []);

  // Standard shadcn "d" keyboard shortcut to toggle light/dark mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key.toLowerCase() === "d") {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggle]);

  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      onClick={toggle}
      aria-label={isDark ? "Switch to light mode (D)" : "Switch to dark mode (D)"}
      title={isDark ? "Switch to light mode (Press D)" : "Switch to dark mode (Press D)"}
      className={className}
    >
      <AppIcon icon={isDark ? Sun01Icon : Moon02Icon} size={16} />
    </Button>
  );
}
