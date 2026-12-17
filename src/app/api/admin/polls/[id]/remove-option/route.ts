import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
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
    const body = (await request.json()) as { label?: string };
    const label = body.label?.trim();
    if (!label) {
      return NextResponse.json({ error: "Option label is required." }, { status: 400 });
    }

    const db = await getDb();
    const res = await db.execute(
      `DELETE FROM question_options
       WHERE LOWER(TRIM(label)) = LOWER(TRIM(?))
         AND question_id IN (SELECT id FROM poll_questions WHERE poll_id = ?)`,
      [label, pollId]
    );

    broadcastAdminUpdate("option_removed");
    return NextResponse.json({ ok: true, removedCount: res.changes });
  } catch {
    return NextResponse.json(
      { error: "Failed to remove option across questions." },
      { status: 500 }
    );
  }
}
