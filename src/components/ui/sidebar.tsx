"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

interface SidebarContextValue {
  open: boolean;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

const SidebarContext = React.createContext<SidebarContextValue | null>(null);

export function useSidebar() {
  const ctx = React.useContext(SidebarContext);
  if (!ctx) {
    throw new Error("useSidebar must be used within a SidebarProvider");
  }
  return ctx;
}

export function SidebarProvider({
  defaultOpen = true,
  className,
  children,
}: {
  defaultOpen?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  return (
    <SidebarContext.Provider value={{ open, setOpen }}>
      <div
        className={cn(
          "group/sidebar-wrapper flex min-h-dvh w-full bg-background text-foreground",
          className
        )}
      >
        {children}
      </div>
    </SidebarContext.Provider>
  );
}

export function Sidebar({
  side = "left",
  variant = "sidebar",
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLElement> & {
  side?: "left" | "right";
  variant?: "sidebar" | "inset";
}) {
  return (
    <aside
      data-side={side}
      data-variant={variant}
      className={cn(
        "sticky top-0 flex h-screen w-80 shrink-0 flex-col bg-background text-foreground xl:w-96",
        variant === "inset"
          ? side === "right"
            ? "py-2 pr-2"
            : "py-2 pl-2"
          : side === "left"
            ? "border-r border-border"
            : "border-l border-border",
        className
      )}
      {...props}
    >
      <div
        className={cn(
          "flex h-full w-full flex-col overflow-hidden",
          variant === "inset" &&
            "rounded-3xl border border-border bg-card"
        )}
      >
        {children}
      </div>
    </aside>
  );
}

export function SidebarInset({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "relative flex min-w-0 flex-1 flex-col bg-background",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function SidebarHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex flex-col gap-2 border-b border-border p-3",
        className
      )}
      {...props}
    />
  );
}

export function SidebarContent({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3",
        className
      )}
      {...props}
    />
  );
}

export function SidebarFooter({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex flex-col gap-2 border-t border-white/[0.06] p-3",
        className
      )}
      {...props}
    />
  );
}

export function SidebarGroup({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col gap-1.5", className)} {...props} />;
}

export function SidebarGroupLabel({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "px-1 text-[11px] font-medium tracking-wide text-[#71717A] uppercase",
        className
      )}
      {...props}
    />
  );
}

export function SidebarSeparator({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("my-1 h-px w-full bg-white/[0.06]", className)}
      {...props}
    />
  );
}
