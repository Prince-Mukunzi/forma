import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { createParticipant, getDefaultPoll } from "@/lib/db";
import { broadcastAdminUpdate } from "@/lib/events";

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      poll_id?: string;
      name?: string;
      email?: string;
      phone?: string;
      pin?: string;
    };
    if (!body.name || !body.name.trim()) {
      return NextResponse.json({ error: "Participant name is required." }, { status: 400 });
    }
    const pollId = body.poll_id || (await getDefaultPoll())?.id;
    if (!pollId) {
      return NextResponse.json({ error: "No project found." }, { status: 404 });
    }
    const participant = await createParticipant({
      poll_id: pollId,
      name: body.name,
      email: body.email,
      phone: body.phone,
      pin: body.pin,
    });
    broadcastAdminUpdate("participant_created");
    return NextResponse.json({ participant }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Failed to create participant." }, { status: 500 });
  }
}
