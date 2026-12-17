import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { getParticipantSubmission, listAllSubmissions } from "@/lib/db";

export async function GET(request: Request) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const pollId = searchParams.get("pollId");
  const participantId = searchParams.get("participantId");

  if (!pollId) {
    return NextResponse.json({ error: "pollId is required." }, { status: 400 });
  }

  if (participantId) {
    const submission = await getParticipantSubmission(pollId, participantId);
    return NextResponse.json({ submission });
  }

  const submissions = await listAllSubmissions(pollId);
  return NextResponse.json({ submissions });
}
