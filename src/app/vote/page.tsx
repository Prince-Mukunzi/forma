import React, { Suspense } from "react";
import { VotingExperience } from "@/components/VotingExperience";

export default async function VotePage({
  searchParams,
}: {
  searchParams: Promise<{ poll?: string; code?: string; preview?: string }>;
}) {
  const params = await searchParams;
  return (
    <Suspense fallback={<div className="min-h-dvh bg-background" />}>
      <VotingExperience
        initialPollSlug={params.poll ?? null}
        initialInviteCode={params.code ?? null}
        previewMode={params.preview === "1"}
      />
    </Suspense>
  );
}
