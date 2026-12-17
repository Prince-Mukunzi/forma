import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { calculatePollResults, getPollByIdOrSlug } from "@/lib/db";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const pollParam = searchParams.get("poll") || searchParams.get("pollId");
  const poll = await getPollByIdOrSlug(pollParam);
  if (!poll) {
    return NextResponse.json({ error: "Poll not found." }, { status: 404 });
  }

  const adminSession = await getAdminSession();

  if (poll.status !== "closed" && !adminSession) {
    return NextResponse.json(
      {
        error: "The ceremony presentation is locked until this poll is closed.",
        code: "POLL_STILL_OPEN",
      },
      { status: 403 }
    );
  }

  if (!poll.ceremony_unlocked && !adminSession) {
    return NextResponse.json(
      {
        error: "The organizer has not launched the ceremony presentation yet.",
        code: "CEREMONY_NOT_LAUNCHED",
      },
      { status: 403 }
    );
  }

  const results = await calculatePollResults(poll.id, Boolean(adminSession));
  return NextResponse.json({
    ...results,
    preview_mode: poll.status !== "closed" || !poll.ceremony_unlocked,
  });
}
