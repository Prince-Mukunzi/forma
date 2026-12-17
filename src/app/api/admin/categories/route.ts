import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { createQuestion, getDefaultPoll } from "@/lib/db";
import { broadcastAdminUpdate } from "@/lib/events";
import type { QuestionType } from "@/lib/types";

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      poll_id?: string;
      title?: string;
      description?: string;
      question_type?: QuestionType;
      required?: boolean;
      min_selections?: number | null;
      max_selections?: number | null;
      special_instruction?: string | null;
      theme_accent?: string;
    };
    if (!body.title?.trim()) {
      return NextResponse.json({ error: "Question title is required." }, { status: 400 });
    }
    const targetPollId = body.poll_id || (await getDefaultPoll())?.id;
    if (!targetPollId) {
      return NextResponse.json({ error: "No project found." }, { status: 404 });
    }
    const question = await createQuestion({
      poll_id: targetPollId,
      title: body.title,
      description: body.description,
      question_type: body.question_type,
      required: body.required,
      min_selections: body.min_selections,
      max_selections: body.max_selections,
      special_instruction: body.special_instruction,
      theme_accent: body.theme_accent,
    });
    broadcastAdminUpdate("question_created");
    return NextResponse.json({ question }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Failed to create question." }, { status: 500 });
  }
}
