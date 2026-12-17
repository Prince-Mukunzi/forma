"use client";

import React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { AppIcon } from "@/components/AppIcon";
import { Button } from "@/components/ui/button";

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 400, damping: 30 }}
            className="pointer-events-auto flex items-center justify-between gap-3 rounded-3xl border border-border bg-popover px-4 py-3 text-popover-foreground shadow-2xl"
          >
            <div className="min-w-0">
              <p className="text-xs font-semibold text-foreground">{t.title}</p>
              {t.description && (
                <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                  {t.description}
                </p>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {t.actionLabel && t.onAction && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    t.onAction?.();
                    onDismiss(t.id);
                  }}
                  className="h-7 px-3 text-[11px]"
                >
                  {t.actionLabel}
                </Button>
              )}
              <button
                type="button"
                onClick={() => onDismiss(t.id)}
                className="rounded-full p-1 text-muted-foreground transition hover:bg-secondary hover:text-foreground"
                aria-label="Dismiss notification"
              >
                <AppIcon icon={Cancel01Icon} size={13} animateOnHover={false} />
              </button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
