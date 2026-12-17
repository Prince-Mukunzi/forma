import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { addQuestionOption } from "@/lib/db";
import { broadcastAdminUpdate } from "@/lib/events";

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      question_id?: string;
      category_id?: string;
      label?: string;
      name?: string;
      description?: string;
      tagline?: string;
      avatar_url?: string;
    };
    const questionId = body.question_id || body.category_id;
    const label = body.label || body.name;
    if (!questionId || !label?.trim()) {
      return NextResponse.json(
        { error: "Question and option label are required." },
        { status: 400 }
      );
    }
    const option = await addQuestionOption({
      question_id: questionId,
      label,
      description: body.description ?? body.tagline,
      avatar_url: body.avatar_url,
    });
    broadcastAdminUpdate("option_added");
    return NextResponse.json({ option }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Failed to add option." }, { status: 500 });
  }
}
