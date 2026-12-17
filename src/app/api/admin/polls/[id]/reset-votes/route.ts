import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { getPollByIdOrSlug, resetAllPollVotes } from "@/lib/db";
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
    return NextResponse.json({ error: "Poll id required" }, { status: 400 });
  }

  const poll = await getPollByIdOrSlug(id);
  if (!poll) {
    return NextResponse.json({ error: "Poll not found" }, { status: 404 });
  }

  await resetAllPollVotes(poll.id);
  broadcastAdminUpdate("votes_reset");
  return NextResponse.json({ ok: true });
}
