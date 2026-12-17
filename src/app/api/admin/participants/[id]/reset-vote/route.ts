import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { resetParticipantVote } from "@/lib/db";
import { broadcastAdminUpdate } from "@/lib/events";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Participant id required" }, { status: 400 });
  }

  const ok = await resetParticipantVote(id);
  if (!ok) {
    return NextResponse.json({ error: "Participant not found" }, { status: 404 });
  }

  broadcastAdminUpdate("vote_reset");
  return NextResponse.json({ ok: true });
}
