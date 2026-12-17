import React, { Suspense } from "react";
import { VotingExperience } from "@/components/VotingExperience";

export default function HomePage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#07070A]" />}>
      <VotingExperience />
    </Suspense>
  );
}
