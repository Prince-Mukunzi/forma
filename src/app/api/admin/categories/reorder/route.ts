import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { reorderQuestions } from "@/lib/db";
import { broadcastAdminUpdate } from "@/lib/events";

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { orderedIds?: string[] };
    if (!Array.isArray(body.orderedIds)) {
      return NextResponse.json({ error: "Invalid orderedIds array." }, { status: 400 });
    }
    await reorderQuestions(body.orderedIds);
    broadcastAdminUpdate("questions_reordered");
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Failed to reorder questions." }, { status: 500 });
  }
}
