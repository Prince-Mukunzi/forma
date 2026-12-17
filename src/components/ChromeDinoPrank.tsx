"use client";

import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";

export function ChromeDinoPrank({ phase }: { phase: "offline" | "gotcha" }) {
  const [dinoY, setDinoY] = useState(0);
  const [isJumping, setIsJumping] = useState(false);

  useEffect(() => {
    const triggerJump = () => {
      if (isJumping || phase !== "offline") return;
      setIsJumping(true);
      setDinoY(-44);
      window.setTimeout(() => setDinoY(0), 260);
      window.setTimeout(() => setIsJumping(false), 500);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        triggerJump();
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [isJumping, phase]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#FFFFFF] px-6 text-[#5F6368] select-none">
      {phase === "offline" ? (
        <div className="w-full max-w-[540px] text-left">
          {/* Pixel-art Chrome T-Rex */}
          <div className="relative mb-6 h-16 border-b border-[#5F6368]/30 overflow-hidden">
            <motion.div
              animate={{ y: dinoY }}
              transition={{ duration: 0.24, ease: "easeOut" }}
              className="absolute bottom-0 left-1"
            >
              <svg
                width="44"
                height="48"
                viewBox="0 0 44 48"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  fill="#535353"
                  d="M22 2h16v2h2v10h-2v2h-8v2h4v2h-6v4h4v4h-2v-2h-2v6h-2v4h-2v2h-2v6h2v2h-4v-6h-2v-4h-4v4h2v2h-4v-8h-2v-2H8v-2H6v-2H4v-2H2V14h2v4h2v2h4v-2h4v-2h4v-2h2v-2h2V4h2V2zm4 4v2h2V6h-2z"
                />
              </svg>
            </motion.div>
          </div>

          <h1 className="text-[24px] font-medium leading-snug text-[#202124]">
            There is no Internet connection
          </h1>
          <p className="mt-4 text-[15px] text-[#5F6368]">Try:</p>
          <ul className="mt-2 list-disc space-y-1.5 pl-6 text-[15px] text-[#5F6368]">
            <li>Checking the network cables, modem, and router</li>
            <li>Reconnecting to Wi-Fi</li>
            <li className="text-[#1A73E8]">Running Network Diagnostics</li>
          </ul>
          <p className="mt-6 font-mono text-[12px] tracking-wide text-[#5F6368]">
            ERR_INTERNET_DISCONNECTED
          </p>
        </div>
      ) : (
        <motion.p
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          className="font-display text-3xl font-bold tracking-tight text-[#202124] sm:text-5xl"
        >
          Wait. Wi-Fi&apos;s fine. Gotcha.
        </motion.p>
      )}
    </div>
  );
}
