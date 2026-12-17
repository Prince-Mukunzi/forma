"use client";

import React, { useRef, useState } from "react";
import {
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  type MotionValue,
} from "framer-motion";

export interface DockItemConfig {
  id: string;
  label: string;
  icon: React.ElementType;
  active?: boolean;
  badge?: number | string;
  onClick: () => void;
  dividerBefore?: boolean;
}

interface MacDockProps {
  items: DockItemConfig[];
}

export function MacDock({ items }: MacDockProps) {
  const mouseX = useMotionValue<number>(Infinity);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center px-4">
      <motion.nav
        aria-label="Studio Dock"
        onMouseMove={(e) => mouseX.set(e.pageX)}
        onMouseLeave={() => mouseX.set(Infinity)}
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 320, damping: 28 }}
        className="pointer-events-auto flex h-16 items-end gap-2 rounded-[22px] border border-white/15 bg-[#161618]/80 px-3 pb-2.5 shadow-[0_20px_50px_rgba(0,0,0,0.75)] backdrop-blur-2xl"
      >
        {items.map((item) => (
          <React.Fragment key={item.id}>
            {item.dividerBefore && (
              <div className="mx-1 mb-1.5 h-8 w-px shrink-0 bg-white/15" />
            )}
            <DockIcon item={item} mouseX={mouseX} />
          </React.Fragment>
        ))}
      </motion.nav>
    </div>
  );
}

function DockIcon({
  item,
  mouseX,
}: {
  item: DockItemConfig;
  mouseX: MotionValue<number>;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [hovered, setHovered] = useState(false);

  const distance = useTransform(mouseX, (val) => {
    const bounds = ref.current?.getBoundingClientRect() ?? { x: 0, width: 0 };
    return val - bounds.x - bounds.width / 2;
  });

  const widthSync = useTransform(distance, [-140, 0, 140], [44, 66, 44]);
  const width = useSpring(widthSync, { mass: 0.12, stiffness: 220, damping: 16 });
  const Icon = item.icon;

  return (
    <div className="relative flex flex-col items-center">
      {/* Floating macOS Tooltip */}
      {hovered && (
        <motion.div
          initial={{ opacity: 0, y: 4, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          className="pointer-events-none absolute -top-10 whitespace-nowrap rounded-lg border border-white/15 bg-[#1E1E21]/95 px-2.5 py-1 text-[11px] font-medium text-white shadow-lg backdrop-blur-md"
        >
          {item.label}
        </motion.div>
      )}

      <motion.button
        ref={ref}
        type="button"
        style={{ width, height: width }}
        onClick={item.onClick}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        whileTap={{ scale: 0.9 }}
        aria-label={item.label}
        className={`relative flex items-center justify-center rounded-2xl border transition-colors ${
          item.active
            ? "border-white/40 bg-white text-[#0A0A0A] shadow-[0_4px_20px_rgba(255,255,255,0.2)]"
            : "border-white/10 bg-[#232327]/90 text-[#E5E5E5] hover:border-white/25 hover:bg-[#2C2C31]"
        }`}
      >
        <Icon className="h-[46%] w-[46%]" />

        {item.badge !== undefined && (
          <span
            className={`absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[10px] font-semibold ${
              item.active
                ? "bg-[#0A0A0A] text-white border border-white/20"
                : "bg-white text-[#0A0A0A]"
            }`}
          >
            {item.badge}
          </span>
        )}
      </motion.button>

      {/* Active Dot Indicator */}
      <div
        className={`mt-1 h-1 w-1 rounded-full transition-opacity ${
          item.active ? "bg-white opacity-100" : "opacity-0"
        }`}
      />
    </div>
  );
}
