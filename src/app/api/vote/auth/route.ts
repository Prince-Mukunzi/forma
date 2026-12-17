import { NextResponse } from "next/server";
import { signToken, verifyPasscode, VOTER_COOKIE } from "@/lib/auth";
import {
  getParticipantAuthRecord,
  getPollByIdOrSlug,
  getVotingSessionProgress,
  startOrResumeVotingSession,
} from "@/lib/db";
import { broadcastAdminUpdate } from "@/lib/events";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      participantId?: string;
      pin?: string;
      email?: string;
    };
    const { participantId, pin, email } = body;

    if (!participantId || (!pin && !email)) {
      return NextResponse.json(
        { error: "Please select your name and enter your verification PIN or email." },
        { status: 400 }
      );
    }

    const record = await getParticipantAuthRecord(participantId);
    if (!record) {
      return NextResponse.json({ error: "Participant not found." }, { status: 404 });
    }

    const pinValid = Boolean(pin && verifyPasscode(pin, record.passcode_hash));
    const emailValid = Boolean(
      email &&
        record.email &&
        email.trim().toLowerCase() === record.email.trim().toLowerCase()
    );

    if (!pinValid && !emailValid) {
      return NextResponse.json(
        {
          error: email
            ? "That email does not match our records for this respondent."
            : "Incorrect verification PIN. Please check your invite and try again.",
        },
        { status: 401 }
      );
    }

    const poll = await getPollByIdOrSlug(record.poll_id);
    if (!poll || (poll.status !== "open" && record.voting_status !== "completed")) {
      return NextResponse.json(
        { error: "This poll is currently closed by the organizer." },
        { status: 403 }
      );
    }

    let draftAnswers = {};
    let currentQuestionIndex = 0;
    if (record.voting_status !== "completed") {
      draftAnswers = await startOrResumeVotingSession(poll.id, record.id);
      currentQuestionIndex = (await getVotingSessionProgress(record.id)).currentQuestionIndex;
      broadcastAdminUpdate("participant_started");
    }

    const token = signToken({
      sub: record.id,
      role: "voter",
      exp: Date.now() + 1000 * 60 * 60 * 12,
    });

    const response = NextResponse.json({
      participant: {
        id: record.id,
        name: record.name,
        voting_status: record.voting_status === "completed" ? "completed" : "in_progress",
      },
      draftAnswers,
      currentQuestionIndex,
    });

    const isHttps =
      request.headers.get("x-forwarded-proto") === "https" ||
      request.url.startsWith("https://");

    response.cookies.set(VOTER_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: 60 * 60 * 12,
    });

    return response;
  } catch {
    return NextResponse.json({ error: "Authentication failed." }, { status: 500 });
  }
}
