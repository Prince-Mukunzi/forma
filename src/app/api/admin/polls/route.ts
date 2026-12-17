import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { createPoll, listPolls } from "@/lib/db";
import { broadcastAdminUpdate } from "@/lib/events";
import type { IdentityMode } from "@/lib/types";

export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ polls: await listPolls() });
}

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = (await request.json()) as {
      title?: string;
      description?: string;
      identity_mode?: IdentityMode;
      welcome_headline?: string;
    };
    if (!body.title?.trim()) {
      return NextResponse.json({ error: "Poll title is required." }, { status: 400 });
    }
    const poll = await createPoll({
      title: body.title,
      description: body.description,
      identity_mode: body.identity_mode,
      welcome_headline: body.welcome_headline,
    });
    broadcastAdminUpdate("poll_created");
    return NextResponse.json({ poll }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Failed to create poll." }, { status: 500 });
  }
}
