import { NextResponse } from "next/server";
import { getVoterSession } from "@/lib/auth";
import {
  getParticipantByInviteCode,
  getParticipantPublicById,
  getPollByIdOrSlug,
  getVotingSessionProgress,
  listParticipantsPublic,
  listPolls,
  listQuestionsWithOptions,
  startOrResumeVotingSession,
} from "@/lib/db";
import type { SubmissionAnswerInput } from "@/lib/types";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const pollParam = searchParams.get("poll");
  const inviteCode = searchParams.get("code");

  let preselectedParticipant: {
    id: string;
    poll_id: string;
    name: string;
    voting_status: string;
  } | null = null;

  if (inviteCode) {
    preselectedParticipant = await getParticipantByInviteCode(inviteCode);
  }

  const poll =
    await getPollByIdOrSlug(pollParam || preselectedParticipant?.poll_id) ?? (await listPolls())[0] ?? null;

  if (!poll) {
    return NextResponse.json({
      poll: null,
      participants: [],
      questions: [],
      preselectedParticipant: null,
      currentParticipant: null,
      draftAnswers: {},
      currentQuestionIndex: 0,
    });
  }

  const participants =
    poll.identity_mode === "full_anonymous" ? [] : await listParticipantsPublic(poll.id);
  const questions = await listQuestionsWithOptions(poll.id);

  const session = await getVoterSession();
  let currentParticipant = null;
  let draftAnswers: Record<string, SubmissionAnswerInput> = {};
  let currentQuestionIndex = 0;

  if (session && poll.identity_mode !== "full_anonymous") {
    const found = await getParticipantPublicById(session.sub);
    if (found && found.poll_id === poll.id) {
      currentParticipant = found;
      if (found.voting_status === "in_progress") {
        draftAnswers = await startOrResumeVotingSession(poll.id, found.id);
        currentQuestionIndex = (await getVotingSessionProgress(found.id)).currentQuestionIndex;
      }
    }
  }

  return NextResponse.json({
    poll,
    participants,
    questions,
    preselectedParticipant,
    currentParticipant,
    draftAnswers,
    currentQuestionIndex,
  });
}
