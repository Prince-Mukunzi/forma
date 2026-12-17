import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { calculatePollResults, getPollByIdOrSlug, updatePoll } from "@/lib/db";
import { broadcastAdminUpdate } from "@/lib/events";
import { DEFAULT_GROQ_MODEL, getServerGroqApiKey } from "@/lib/groq-agent";
import type { CeremonyQuestionCopy } from "@/lib/types";

interface GeneratedStory {
  opening_eyebrow: string;
  opening_headline: string;
  opening_subtext: string;
  numbers_headline: string;
  numbers_subtext: string;
  highlights_headline: string;
  highlights_subtext: string;
  final_headline: string;
  final_subtext: string;
  question_copy: Record<string, CeremonyQuestionCopy>;
}

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      pollId?: string;
      tone?: string;
      model?: string;
      apiKey?: string;
    };

    const poll = await getPollByIdOrSlug(body.pollId);
    if (!poll) {
      return NextResponse.json({ error: "Poll not found." }, { status: 404 });
    }

    const apiKey = body.apiKey?.trim() || getServerGroqApiKey();
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "Missing Groq API key. Add GROQ_API_KEY to .env.local or paste your key in Kairo AI.",
        },
        { status: 400 }
      );
    }

    const results = await calculatePollResults(poll.id, false);
    const tone =
      body.tone?.trim() ||
      poll.ceremony_config?.ai_tone ||
      "Spotify Wrapped meets Oscars: suspenseful, witty, warm, and dramatic";

    const compactContext = {
      poll_title: poll.title,
      poll_description: poll.description,
      poll_status: poll.status,
      overview: results.overview,
      wrapped_stats: results.wrapped_stats,
      questions: results.questions.map((q) => ({
        question_id: q.question_id,
        title: q.title,
        description: q.description,
        question_type: q.question_type,
        total_responses: q.total_responses,
        is_tie: q.is_tie,
        winners: q.winners.map((w) => ({
          label: w.label,
          votes: w.votes,
          percentage: w.percentage,
        })),
        runner_up: q.runner_up
          ? {
              label: q.runner_up.label,
              votes: q.runner_up.votes,
              percentage: q.runner_up.percentage,
            }
          : null,
        average_rating: q.average_rating,
        sample_text_responses: q.text_responses.slice(0, 3).map((t) => t.text),
      })),
    };

    const systemPrompt = `You are a sharp, witty live-show writer (think Spotify Wrapped meets a late-night awards host).
Given a poll's live or final results context, write short, punchy, conversational lines that build real tension before each reveal and react honestly to the actual numbers.

STRICT STYLE RULES:
- NEVER use AI clichés or corporate fluff: NO "every voice", "shaped the story", "unforgettable journey", "plot twists", "chapter 01", "by the numbers", "celebrate", "tapestry", "delve", or emojis.
- Write like a real person talking to a room of friends or teammates. Short sentences. Dry wit. Natural pacing.
- In "intro_line", build curiosity WITHOUT ever spoiling or hinting at the winner's name.
- In "reveal_line", react to the actual margin, tie, or landslide (e.g., "Won by a single vote.", "Not even close.", "Yeah, everyone saw that coming.").

Return ONLY valid JSON matching this exact schema:
{
  "opening_eyebrow": "2-4 words, e.g. '2026 Results'",
  "opening_headline": "3-7 words, punchy opening hook",
  "opening_subtext": "1 short conversational sentence",
  "numbers_headline": "2-5 words introducing turnout",
  "numbers_subtext": "1 short witty reaction to turnout",
  "highlights_headline": "3-6 words introducing the close races / splits",
  "highlights_subtext": "1 short teaser sentence",
  "final_headline": "2-5 words clean sign-off",
  "final_subtext": "1 short closing line",
  "question_copy": {
    "<question_id>": {
      "intro_line": "1 short suspenseful setup line BEFORE reveal (no spoilers)",
      "reveal_line": "1 short reaction line AFTER reveal"
    }
  }
}
- Include an entry in "question_copy" for EVERY question_id in the context.`;

    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: body.model || DEFAULT_GROQ_MODEL,
        temperature: 0.8,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: `Desired Tone & Direction: ${tone}\n\nPoll Context:\n${JSON.stringify(
              compactContext,
              null,
              2
            )}`,
          },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json(
        { error: `Groq API error: ${errText.slice(0, 300)}` },
        { status: 502 }
      );
    }

    const completion = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = completion.choices?.[0]?.message?.content?.trim() || "";
    const parsed = JSON.parse(rawContent) as Partial<GeneratedStory>;

    const story: GeneratedStory = {
      opening_eyebrow: parsed.opening_eyebrow || "Your Story, Unwrapped",
      opening_headline: parsed.opening_headline || "Every voice shaped the story.",
      opening_subtext: parsed.opening_subtext || poll.description,
      numbers_headline: parsed.numbers_headline || "First, let's look at the numbers.",
      numbers_subtext: parsed.numbers_subtext || "Here is how everyone showed up.",
      highlights_headline: parsed.highlights_headline || "Plot twists & standout moments.",
      highlights_subtext: parsed.highlights_subtext || "Some of these races were closer than you think.",
      final_headline: parsed.final_headline || "That's a wrap.",
      final_subtext: parsed.final_subtext || "Thank you for making this unforgettable.",
      question_copy:
        parsed.question_copy && typeof parsed.question_copy === "object"
          ? parsed.question_copy
          : {},
    };

    const updated = await updatePoll(poll.id, {
      ceremony_config: {
        ai_tone: tone,
        ...story,
      },
    });
    broadcastAdminUpdate("poll_updated");

    return NextResponse.json({
      story,
      ceremony_config: updated?.ceremony_config,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to generate storytelling";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
