"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight01Icon, Search01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { AppIcon } from "@/components/AppIcon";

export interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: CommandItem[];
}

export function CommandPalette({ open, onOpenChange, items }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.label.toLowerCase().includes(q) ||
        it.group.toLowerCase().includes(q) ||
        (it.hint && it.hint.toLowerCase().includes(q))
    );
  }, [items, query]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onOpenChange(false);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIdx((i) => (filtered.length > 0 ? (i + 1) % filtered.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIdx((i) =>
          filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === "Enter" && filtered[selectedIdx]) {
        e.preventDefault();
        filtered[selectedIdx].onSelect();
        onOpenChange(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, filtered, selectedIdx, onOpenChange]);

  const groups = new Map<string, { item: CommandItem; globalIndex: number }[]>();
  filtered.forEach((item, idx) => {
    const arr = groups.get(item.group) ?? [];
    arr.push({ item, globalIndex: idx });
    groups.set(item.group, arr);
  });

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-[14vh] backdrop-blur-xs"
          onClick={() => onOpenChange(false)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -8 }}
            transition={{ type: "spring", stiffness: 400, damping: 30 }}
            className="w-full max-w-lg overflow-hidden rounded-3xl border border-border bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center border-b border-border px-3.5">
              <AppIcon
                icon={Search01Icon}
                size={16}
                className="mr-2.5 text-muted-foreground"
                animateOnHover={false}
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search polls, members, actions..."
                className="h-12 w-full bg-transparent text-sm text-white placeholder-[#71717A] outline-none"
                autoFocus
              />
            </div>

            <div className="max-h-[340px] overflow-y-auto p-2 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
              {filtered.length === 0 ? (
                <p className="py-10 text-center text-xs text-muted-foreground">
                  No matching commands.
                </p>
              ) : (
                Array.from(groups.entries()).map(([groupName, entries]) => (
                  <div key={groupName} className="mb-2 last:mb-0">
                    <p className="px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground">
                      {groupName}
                    </p>
                    <div className="space-y-0.5">
                      {entries.map(({ item, globalIndex }) => {
                        const active = globalIndex === selectedIdx;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onMouseEnter={() => setSelectedIdx(globalIndex)}
                            onClick={() => {
                              item.onSelect();
                              onOpenChange(false);
                            }}
                            className={`flex w-full items-center justify-between rounded-full px-3 py-2.5 text-left text-sm transition ${
                              active
                                ? "border border-border bg-[#1C1C1F] text-white"
                                : "border border-transparent text-foreground hover:bg-white/[0.04]"
                            }`}
                          >
                            <span className="flex items-center gap-2.5">
                              <AppIcon
                                icon={ArrowRight01Icon}
                                size={14}
                                className="text-muted-foreground"
                              />
                              <span>{item.label}</span>
                            </span>
                            {item.hint && (
                              <span className="font-mono text-[11px] text-muted-foreground">
                                {item.hint}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="flex items-center justify-between border-t border-border bg-[#0D0D0F] px-3.5 py-2 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded border border-border bg-secondary">
                  <AppIcon icon={Tick02Icon} size={12} animateOnHover={false} />
                </span>
                Go / Execute
              </span>
              <span>Esc to close</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
