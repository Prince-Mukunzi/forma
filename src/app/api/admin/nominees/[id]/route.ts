import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { deleteQuestionOption } from "@/lib/db";
import { broadcastAdminUpdate } from "@/lib/events";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const deleted = await deleteQuestionOption(id);
  if (!deleted) {
    return NextResponse.json({ error: "Option not found." }, { status: 404 });
  }
  broadcastAdminUpdate("option_deleted");
  return NextResponse.json({ ok: true });
}
