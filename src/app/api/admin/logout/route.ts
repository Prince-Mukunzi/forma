import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { ADMIN_COOKIE } from "@/lib/auth";
import { auth, ensureBetterAuthMigrated } from "@/lib/better-auth";

export async function POST() {
  try {
    await ensureBetterAuthMigrated();
    await auth.api.signOut({ headers: await headers() });
  } catch {
    // Ignore if no Better Auth session
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(ADMIN_COOKIE);
  return response;
}
