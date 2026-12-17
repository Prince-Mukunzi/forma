import { NextResponse } from "next/server";
import { getVoterSession } from "@/lib/auth";
import { saveDraftAnswers } from "@/lib/db";
import { broadcastAdminUpdate } from "@/lib/events";
import type { SubmissionAnswerInput } from "@/lib/types";

export async function POST(request: Request) {
  const session = await getVoterSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      draftAnswers?: Record<string, SubmissionAnswerInput>;
      currentQuestionIndex?: number;
    };
    if (!body.draftAnswers || typeof body.draftAnswers !== "object") {
      return NextResponse.json({ error: "Invalid draft payload" }, { status: 400 });
    }
    await saveDraftAnswers(session.sub, body.draftAnswers, body.currentQuestionIndex);
    broadcastAdminUpdate("draft_updated");
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Failed to save draft" }, { status: 500 });
  }
}
