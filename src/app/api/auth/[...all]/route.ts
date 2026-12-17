import { toNextJsHandler } from "better-auth/next-js";
import { NextResponse } from "next/server";
import { auth, ensureBetterAuthMigrated } from "@/lib/better-auth";

const handler = toNextJsHandler(auth);

export async function GET(request: Request) {
  try {
    await ensureBetterAuthMigrated();
    return await handler.GET(request);
  } catch (err) {
    console.error("[auth GET]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Auth error" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    await ensureBetterAuthMigrated();
    return await handler.POST(request);
  } catch (err) {
    console.error("[auth POST]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Auth error" },
      { status: 500 }
    );
  }
}
