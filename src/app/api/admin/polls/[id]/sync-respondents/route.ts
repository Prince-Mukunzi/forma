import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import {
  addQuestionOption,
  listParticipantsAdmin,
  listQuestionsWithOptions,
} from "@/lib/db";
import { broadcastAdminUpdate } from "@/lib/events";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id: pollId } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      questionId?: string;
    };

    const participants = await listParticipantsAdmin(pollId);
    if (participants.length === 0) {
      return NextResponse.json(
        { error: "No respondents in this poll yet. Add respondents first." },
        { status: 400 }
      );
    }

    const questions = (await listQuestionsWithOptions(pollId)).filter(
      (q) =>
        (q.question_type === "single_choice" || q.question_type === "multiple_choice") &&
        (!body.questionId || q.id === body.questionId)
    );

    let addedCount = 0;
    for (const q of questions) {
      const existingLabels = new Set(q.options.map((o) => o.label.trim().toLowerCase()));
      for (const p of participants) {
        if (!existingLabels.has(p.name.trim().toLowerCase())) {
          await addQuestionOption({
            question_id: q.id,
            label: p.name,
            description: null,
          });
          existingLabels.add(p.name.trim().toLowerCase());
          addedCount += 1;
        }
      }
    }

    broadcastAdminUpdate("options_synced");
    return NextResponse.json({ ok: true, addedCount });
  } catch {
    return NextResponse.json(
      { error: "Failed to sync respondents to options." },
      { status: 500 }
    );
  }
}
