import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import {
  DEFAULT_GROQ_MODEL,
  executeApprovedTools,
  fetchAvailableGroqModels,
  getServerGroqApiKey,
  GROQ_MODELS,
  runGroqAgent,
  type ChatTurn,
} from "@/lib/groq-agent";

export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const serverKey = getServerGroqApiKey();
  const models = serverKey ? await fetchAvailableGroqModels(serverKey) : GROQ_MODELS;
  const preferredDefault =
    models.find((m) => m.id === DEFAULT_GROQ_MODEL)?.id ?? models[0]?.id ?? DEFAULT_GROQ_MODEL;

  return NextResponse.json({
    hasServerKey: Boolean(serverKey),
    defaultModel: preferredDefault,
    models,
  });
}

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      action?: "chat" | "execute_tools";
      toolCalls?: Array<{ id: string; tool: string; args: Record<string, unknown> }>;
      messages?: ChatTurn[];
      model?: string;
      apiKey?: string;
      pollId?: string;
    };

    if (body.action === "execute_tools") {
      const calls = Array.isArray(body.toolCalls) ? body.toolCalls : [];
      if (calls.length === 0) {
        return NextResponse.json({ error: "No tool calls provided." }, { status: 400 });
      }
      const result = executeApprovedTools(calls, body.pollId);
      return NextResponse.json(result);
    }

    const apiKey = body.apiKey?.trim() || getServerGroqApiKey();
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "Missing Groq API key. Add GROQ_API_KEY to .env.local or paste your key in Kairo.",
        },
        { status: 400 }
      );
    }

    const messages = Array.isArray(body.messages)
      ? body.messages.filter(
          (m): m is ChatTurn =>
            Boolean(m) &&
            (m.role === "user" || m.role === "assistant") &&
            typeof m.content === "string" &&
            m.content.trim().length > 0
        )
      : [];

    if (messages.length === 0) {
      return NextResponse.json(
        { error: "At least one message is required." },
        { status: 400 }
      );
    }

    const result = await runGroqAgent({
      messages,
      model: body.model,
      apiKey,
      pollId: body.pollId,
    });

    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "AI request failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
