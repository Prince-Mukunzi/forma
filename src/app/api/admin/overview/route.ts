import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { getAdminOverview } from "@/lib/db";

export async function GET(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const pollId = searchParams.get("pollId");
    const data = await getAdminOverview(pollId);
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load admin overview";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
