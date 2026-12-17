import { NextResponse } from "next/server";
import {
  bindParticipantEmailIfEmpty,
  getParticipantAuthRecord,
  getPollByIdOrSlug,
} from "@/lib/db";
import { sendInviteVerificationEmail } from "@/lib/email";
import { broadcastAdminUpdate } from "@/lib/events";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const participantId = typeof body?.participantId === "string" ? body.participantId.trim() : "";
    const emailInput = typeof body?.email === "string" ? body.email.trim() : "";

    if (!participantId) {
      return NextResponse.json({ error: "Please select your name first." }, { status: 400 });
    }

    const record = await getParticipantAuthRecord(participantId);
    if (!record) {
      return NextResponse.json({ error: "Respondent not found." }, { status: 404 });
    }

    const targetEmail = emailInput || record.email?.trim() || "";
    if (!targetEmail || !EMAIL_RE.test(targetEmail)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const bound = await bindParticipantEmailIfEmpty(participantId, targetEmail);
    if (!bound.ok) {
      return NextResponse.json({ error: bound.error }, { status: 400 });
    }

    const poll = await getPollByIdOrSlug(record.poll_id);
    if (!poll) {
      return NextResponse.json({ error: "Poll not found." }, { status: 404 });
    }

    const origin = new URL(req.url).origin;
    const inviteUrl = `${origin}/vote?code=${encodeURIComponent(record.invite_code)}`;

    const result = await sendInviteVerificationEmail({
      to: bound.email,
      recipientName: record.name,
      pollTitle: poll.title,
      inviteUrl,
      pin: record.pin_display,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 500 });
    }

    broadcastAdminUpdate("participant_updated");
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Failed to send verification email." }, { status: 500 });
  }
}
