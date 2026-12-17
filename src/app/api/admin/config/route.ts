import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { getDefaultPoll, updatePoll } from "@/lib/db";
import { broadcastAdminUpdate } from "@/lib/events";
import type { PollStatus } from "@/lib/types";

export async function PATCH(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      pollId?: string;
      event_title?: string;
      event_subtitle?: string;
      status?: PollStatus;
      ceremony_unlocked?: boolean;
    };

    const targetId = body.pollId || (await getDefaultPoll())?.id;
    if (!targetId) {
      return NextResponse.json({ error: "No project found." }, { status: 404 });
    }
    const updated = await updatePoll(targetId, {
      title: body.event_title,
      description: body.event_subtitle,
      status: body.status,
      ceremony_unlocked: body.ceremony_unlocked,
    });
    broadcastAdminUpdate("config_updated");
    return NextResponse.json({ config: updated, poll: updated });
  } catch {
    return NextResponse.json({ error: "Failed to update config" }, { status: 500 });
  }
}
