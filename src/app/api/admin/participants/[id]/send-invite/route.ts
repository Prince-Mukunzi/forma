import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { getParticipantAdminById, getPollByIdOrSlug } from "@/lib/db";
import { sendInviteVerificationEmail } from "@/lib/email";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Participant id required" }, { status: 400 });
  }

  const participant = await getParticipantAdminById(id);
  if (!participant) {
    return NextResponse.json({ error: "Participant not found" }, { status: 404 });
  }

  const email = participant.email?.trim();
  if (!email) {
    return NextResponse.json(
      { error: "This respondent does not have an email address set." },
      { status: 400 }
    );
  }

  const poll = await getPollByIdOrSlug(participant.poll_id);
  if (!poll) {
    return NextResponse.json({ error: "Poll not found" }, { status: 404 });
  }

  const body = (await req.json().catch(() => ({}))) as { customMessage?: string };
  const origin = new URL(req.url).origin;
  const inviteUrl = `${origin}/vote?code=${encodeURIComponent(participant.invite_code)}`;
  const customMessage = body.customMessage
    ? body.customMessage
        .replace(/\{name\}/gi, participant.name)
        .replace(/\{link\}/gi, inviteUrl)
        .replace(/\{pin\}/gi, participant.pin_display)
        .replace(/\{code\}/gi, participant.invite_code)
    : undefined;

  const result = await sendInviteVerificationEmail({
    to: email,
    recipientName: participant.name,
    pollTitle: poll.title,
    inviteUrl,
    pin: participant.pin_display,
    customMessage,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }

  return NextResponse.json({ ok: true, id: result.id });
}
