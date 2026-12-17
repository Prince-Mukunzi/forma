import { NextResponse } from "next/server";
import { getParticipantAuthRecord, getPollByIdOrSlug } from "@/lib/db";
import { sendInviteVerificationEmail } from "@/lib/email";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const participantId = typeof body?.participantId === "string" ? body.participantId.trim() : "";

    if (!participantId) {
      return NextResponse.json({ error: "Participant is required" }, { status: 400 });
    }

    const record = await getParticipantAuthRecord(participantId);
    if (!record) {
      return NextResponse.json({ error: "Participant not found" }, { status: 404 });
    }

    const email = record.email?.trim();
    if (!email) {
      return NextResponse.json(
        { error: "No email address is registered for this respondent." },
        { status: 400 }
      );
    }

    const poll = await getPollByIdOrSlug(record.poll_id);
    if (!poll) {
      return NextResponse.json({ error: "Poll not found" }, { status: 404 });
    }

    const origin = new URL(req.url).origin;
    const inviteUrl = `${origin}/vote?code=${encodeURIComponent(record.invite_code)}`;

    const result = await sendInviteVerificationEmail({
      to: email,
      recipientName: record.name,
      pollTitle: poll.title,
      inviteUrl,
      pin: record.pin_display,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 500 });
    }

    // Never leak raw email address in public endpoint response
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Failed to send verification email" }, { status: 500 });
  }
}
