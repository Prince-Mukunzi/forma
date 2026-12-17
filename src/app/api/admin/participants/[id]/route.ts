import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { deleteParticipant, updateParticipant } from "@/lib/db";
import { broadcastAdminUpdate } from "@/lib/events";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const body = (await request.json()) as {
      name?: string;
      email?: string | null;
      phone?: string | null;
      regenerate_pin?: boolean;
    };
    const updated = await updateParticipant(id, body);
    if (!updated) {
      return NextResponse.json({ error: "Participant not found." }, { status: 404 });
    }
    broadcastAdminUpdate("participant_updated");
    return NextResponse.json({ participant: updated });
  } catch {
    return NextResponse.json({ error: "Failed to update participant." }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const deleted = await deleteParticipant(id);
  if (!deleted) {
    return NextResponse.json({ error: "Participant not found." }, { status: 404 });
  }
  broadcastAdminUpdate("participant_deleted");
  return NextResponse.json({ ok: true });
}
