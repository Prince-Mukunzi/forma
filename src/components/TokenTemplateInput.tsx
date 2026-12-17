"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { cn } from "@/lib/utils";

export interface TemplateTokenOption {
  token: string; // e.g. "{name}"
  label: string; // e.g. "name"
  preview: string; // e.g. "Grace Adebayo"
}

interface TokenTemplateInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  tokens: TemplateTokenOption[];
  placeholder?: string;
  className?: string;
}

const TOKEN_REGEX = /(\{[a-zA-Z0-9_]+\})/g;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildChipHtml(token: string, previewMap: Map<string, TemplateTokenOption>): string {
  const opt = previewMap.get(token.toLowerCase());
  const label = opt ? opt.label : token.replace(/[{}]/g, "");
  const titleAttr = opt ? `title="${escapeHtml(opt.preview)}"` : "";
  return `<span contenteditable="false" data-token="${escapeHtml(
    token
  )}" ${titleAttr} class="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2.5 py-0.5 mx-0.5 text-[11px] font-medium text-foreground select-none align-baseline">${escapeHtml(
    label
  )}</span>`;
}

function templateToHtml(
  template: string,
  previewMap: Map<string, TemplateTokenOption>
): string {
  if (!template) return "";
  return template
    .split(TOKEN_REGEX)
    .map((part) => {
      if (part.startsWith("{") && part.endsWith("}") && previewMap.has(part.toLowerCase())) {
        return buildChipHtml(part, previewMap);
      }
      return escapeHtml(part);
    })
    .join("");
}

function serializeDom(root: HTMLElement): string {
  let out = "";
  root.childNodes.forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += (node.textContent ?? "").replace(/\u00A0/g, " ");
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      const token = el.getAttribute("data-token");
      if (token) {
        out += token;
      } else if (el.tagName === "BR") {
        out += " ";
      } else {
        out += serializeDom(el);
      }
    }
  });
  return out;
}

export function TokenTemplateInput({
  value,
  onChange,
  tokens,
  placeholder = "Type your invite message... Type { to insert a variable",
  className,
}: TokenTemplateInputProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const lastSyncedValueRef = useRef<string>("");

  const [menuOpen, setMenuOpen] = useState(false);
  const [filterQuery, setFilterQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);

  const previewMap = useMemo(() => {
    const map = new Map<string, TemplateTokenOption>();
    for (const t of tokens) {
      map.set(t.token.toLowerCase(), t);
    }
    return map;
  }, [tokens]);

  const filteredTokens = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return tokens;
    return tokens.filter(
      (t) =>
        t.label.toLowerCase().includes(q) || t.preview.toLowerCase().includes(q)
    );
  }, [tokens, filterQuery]);

  // Sync external value into DOM only when it differs from what DOM already produced
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (value !== lastSyncedValueRef.current) {
      el.innerHTML = templateToHtml(value, previewMap);
      lastSyncedValueRef.current = value;
    }
  }, [value, previewMap]);

  useEffect(() => {
    setActiveIdx(0);
  }, [filterQuery, menuOpen]);

  const emitChange = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const serialized = serializeDom(el);
    lastSyncedValueRef.current = serialized;
    onChange(serialized);
  }, [onChange]);

  const detectTrigger = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) {
      setMenuOpen(false);
      return;
    }
    const range = sel.getRangeAt(0);
    const node = range.startContainer;
    if (node.nodeType !== Node.TEXT_NODE) {
      setMenuOpen(false);
      return;
    }
    const textBefore = (node.textContent ?? "").slice(0, range.startOffset);
    const openIdx = textBefore.lastIndexOf("{");
    const closeIdx = textBefore.lastIndexOf("}");
    if (openIdx !== -1 && openIdx > closeIdx) {
      const query = textBefore.slice(openIdx + 1);
      if (!query.includes(" ")) {
        setFilterQuery(query);
        setMenuOpen(true);
        return;
      }
    }
    setMenuOpen(false);
  }, []);

  const insertTokenAtCaret = useCallback(
    (option: TemplateTokenOption) => {
      const el = editorRef.current;
      if (!el) return;
      el.focus();
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;

      const range = sel.getRangeAt(0);
      const container = range.startContainer;

      // Remove the typed "{query" before the caret if present
      if (container.nodeType === Node.TEXT_NODE) {
        const text = container.textContent ?? "";
        const before = text.slice(0, range.startOffset);
        const openIdx = before.lastIndexOf("{");
        if (openIdx !== -1) {
          const delRange = document.createRange();
          delRange.setStart(container, openIdx);
          delRange.setEnd(container, range.startOffset);
          delRange.deleteContents();
          range.setStart(container, openIdx);
          range.collapse(true);
        }
      }

      // Create atomic badge span
      const wrapper = document.createElement("span");
      wrapper.innerHTML = buildChipHtml(option.token, previewMap);
      const chip = wrapper.firstElementChild as HTMLElement;

      const spaceAfter = document.createTextNode("\u00A0");
      range.insertNode(spaceAfter);
      range.insertNode(chip);

      // Move caret right after the space
      const nextRange = document.createRange();
      nextRange.setStartAfter(spaceAfter);
      nextRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nextRange);

      setMenuOpen(false);
      setFilterQuery("");
      emitChange();
    },
    [emitChange, previewMap]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (menuOpen && filteredTokens.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIdx((i) => (i + 1) % filteredTokens.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIdx((i) => (i - 1 + filteredTokens.length) % filteredTokens.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        insertTokenAtCaret(filteredTokens[activeIdx]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setMenuOpen(false);
        return;
      }
    }

    if (e.key === "Enter") {
      e.preventDefault();
      return;
    }

    // Atomic deletion of badge chip on Backspace
    if (e.key === "Backspace") {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return;
      const range = sel.getRangeAt(0);
      const node = range.startContainer;

      // Case 1: Caret is inside a text node at offset 0 (or after a single nbsp/space? only offset 0)
      if (node.nodeType === Node.TEXT_NODE && range.startOffset === 0) {
        const prev = node.previousSibling as HTMLElement | null;
        if (prev?.nodeType === Node.ELEMENT_NODE && prev.getAttribute("data-token")) {
          e.preventDefault();
          prev.remove();
          emitChange();
          return;
        }
      }

      // Case 2: Caret is directly in the root element right after a chip
      if (node === editorRef.current && range.startOffset > 0) {
        const prev = node.childNodes[range.startOffset - 1] as HTMLElement | null;
        if (prev?.nodeType === Node.ELEMENT_NODE && prev.getAttribute("data-token")) {
          e.preventDefault();
          prev.remove();
          emitChange();
          return;
        }
      }
    }
  };

  return (
    <div className="relative">
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label="Custom invite message template"
        onInput={() => {
          emitChange();
          detectTrigger();
        }}
        onKeyDown={handleKeyDown}
        onClick={detectTrigger}
        onBlur={() => {
          setTimeout(() => setMenuOpen(false), 150);
        }}
        data-placeholder={placeholder}
        className={cn(
          "min-h-11 w-full rounded-full border border-input bg-background px-4 py-2.5 text-xs leading-6 text-foreground shadow-xs outline-none transition-colors focus:border-ring focus:ring-1 focus:ring-ring empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)]",
          className
        )}
      />

      {/* Autocomplete Popover triggered by "{" */}
      <AnimatePresence>
        {menuOpen && filteredTokens.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
            className="absolute left-0 z-50 mt-2 w-72 overflow-hidden rounded-3xl border border-border bg-popover p-1.5 text-popover-foreground shadow-2xl"
          >
            <p className="px-3 py-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              Insert Variable
            </p>
            <div className="space-y-0.5">
              {filteredTokens.map((opt, idx) => {
                const active = idx === activeIdx;
                return (
                  <button
                    key={opt.token}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      insertTokenAtCaret(opt);
                    }}
                    onMouseEnter={() => setActiveIdx(idx)}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-full px-3 py-2 text-left text-xs transition",
                      active
                        ? "bg-secondary text-foreground"
                        : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                    )}
                  >
                    <span className="font-mono font-medium text-foreground">
                      {opt.label}
                    </span>
                    <span className="truncate text-[11px] text-muted-foreground">
                      {opt.preview}
                    </span>
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
