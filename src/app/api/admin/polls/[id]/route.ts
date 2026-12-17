import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { deletePoll, updatePoll } from "@/lib/db";
import { broadcastAdminUpdate } from "@/lib/events";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const body = await request.json();
  const updated = await updatePoll(id, body);
  if (!updated) {
    return NextResponse.json({ error: "Poll not found." }, { status: 404 });
  }
  broadcastAdminUpdate("poll_updated");
  return NextResponse.json({ poll: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const deleted = await deletePoll(id);
  if (!deleted) {
    return NextResponse.json(
      { error: "Cannot delete the only remaining poll." },
      { status: 400 }
    );
  }
  broadcastAdminUpdate("poll_deleted");
  return NextResponse.json({ ok: true });
}
