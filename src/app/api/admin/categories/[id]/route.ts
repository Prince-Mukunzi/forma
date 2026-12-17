import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { deleteQuestion, updateQuestion } from "@/lib/db";
import { broadcastAdminUpdate } from "@/lib/events";
import type { QuestionType } from "@/lib/types";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const body = (await request.json()) as {
    title?: string;
    description?: string;
    question_type?: QuestionType;
    required?: boolean;
    min_selections?: number | null;
    max_selections?: number | null;
    special_instruction?: string | null;
  };
  const updated = await updateQuestion(id, body);
  if (!updated) {
    return NextResponse.json({ error: "Question not found." }, { status: 404 });
  }
  broadcastAdminUpdate("question_updated");
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const deleted = await deleteQuestion(id);
  if (!deleted) {
    return NextResponse.json({ error: "Question not found." }, { status: 404 });
  }
  broadcastAdminUpdate("question_deleted");
  return NextResponse.json({ ok: true });
}
