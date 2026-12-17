import { NextResponse } from "next/server";
import { getVoterSession } from "@/lib/auth";
import {
  getParticipantPublicById,
  getPollByIdOrSlug,
  SubmissionError,
  submitPollResponse,
} from "@/lib/db";
import { broadcastAdminUpdate } from "@/lib/events";
import type { SubmissionAnswerInput } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      pollId?: string;
      answers?: SubmissionAnswerInput[];
    };

    const poll = await getPollByIdOrSlug(body.pollId);
    if (!poll) {
      return NextResponse.json({ error: "Poll not found." }, { status: 404 });
    }
    if (!Array.isArray(body.answers)) {
      return NextResponse.json({ error: "Invalid submission format." }, { status: 400 });
    }

    let participantId: string | null = null;
    if (poll.identity_mode !== "full_anonymous") {
      const session = await getVoterSession();
      if (!session) {
        return NextResponse.json(
          { error: "Your session has expired. Please verify your identity again." },
          { status: 401 }
        );
      }
      const participant = await getParticipantPublicById(session.sub);
      if (!participant || participant.poll_id !== poll.id) {
        return NextResponse.json(
          { error: "Your session does not match this poll." },
          { status: 401 }
        );
      }
      participantId = participant.id;
    }

    const result = await submitPollResponse({
      pollId: poll.id,
      participantId,
      answers: body.answers,
    });
    broadcastAdminUpdate("submission_recorded");

    return NextResponse.json({
      success: true,
      submittedAt: result.submittedAt,
      submissionId: result.submissionId,
    });
  } catch (err) {
    if (err instanceof SubmissionError) {
      const statusMap: Record<SubmissionError["code"], number> = {
        POLL_CLOSED: 403,
        ALREADY_SUBMITTED: 409,
        INCOMPLETE: 400,
        INVALID_ANSWER: 400,
      };
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: statusMap[err.code] }
      );
    }
    return NextResponse.json({ error: "Failed to submit response." }, { status: 500 });
  }
}
