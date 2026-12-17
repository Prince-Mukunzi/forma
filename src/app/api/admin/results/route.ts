import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { calculatePollResults, getDefaultPoll } from "@/lib/db";

export async function GET(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const pollId = searchParams.get("pollId") || (await getDefaultPoll())?.id;
  if (!pollId) {
    return NextResponse.json({ error: "No project found." }, { status: 404 });
  }

  try {
    const results = await calculatePollResults(pollId, true);
    return NextResponse.json(results);
  } catch (err) {
    if (err instanceof Error && err.message === "RESULTS_LOCKED") {
      return NextResponse.json(
        {
          error: "Results are hidden until this poll is closed.",
          code: "RESULTS_LOCKED",
        },
        { status: 403 }
      );
    }
    return NextResponse.json({ error: "Failed to calculate results." }, { status: 500 });
  }
}
