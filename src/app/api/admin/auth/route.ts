import { NextResponse } from "next/server";
import { ADMIN_COOKIE, getAdminSession, signToken } from "@/lib/auth";
import { verifyAdminPasscode } from "@/lib/db";

export async function GET() {
  const session = await getAdminSession();
  return NextResponse.json({
    authenticated: Boolean(session),
    user: session
      ? {
          id: session.sub,
          name: session.name ?? null,
          email: session.email ?? null,
          username: session.username ?? null,
        }
      : null,
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { passcode?: string };
    if (!body.passcode) {
      return NextResponse.json({ error: "Admin passcode is required." }, { status: 400 });
    }

    const admin = await verifyAdminPasscode(body.passcode);
    if (!admin) {
      return NextResponse.json({ error: "Invalid admin passcode." }, { status: 401 });
    }

    const token = signToken({
      sub: admin.id,
      role: "admin",
      exp: Date.now() + 1000 * 60 * 60 * 24,
    });

    const isHttps =
      request.headers.get("x-forwarded-proto") === "https" ||
      request.url.startsWith("https://");

    const response = NextResponse.json({ authenticated: true, admin });
    response.cookies.set(ADMIN_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: 60 * 60 * 24,
    });
    return response;
  } catch {
    return NextResponse.json({ error: "Authentication failed." }, { status: 500 });
  }
}
