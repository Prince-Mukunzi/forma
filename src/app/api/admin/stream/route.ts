import { getAdminSession } from "@/lib/auth";
import { getAdminOverview } from "@/lib/db";
import { subscribeAdminEvents } from "@/lib/events";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const pollId = searchParams.get("pollId");

  const encoder = new TextEncoder();
  let unsubscribe: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const sendSnapshot = async (eventType: string) => {
        try {
          const overview = await getAdminOverview(pollId);
          const payload = JSON.stringify({ eventType, ...overview });
          controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
        } catch {
          // Ignore closed stream
        }
      };

      sendSnapshot("connected");
      unsubscribe = subscribeAdminEvents((evt) => sendSnapshot(evt.type));

      heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: keepalive\n\n`));
        } catch {
          // Ignore closed stream
        }
      }, 20000);
    },
    cancel() {
      if (unsubscribe) unsubscribe();
      if (heartbeat) clearInterval(heartbeat);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
