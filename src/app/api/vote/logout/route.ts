import { NextResponse } from "next/server";
import { VOTER_COOKIE } from "@/lib/auth";

export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(VOTER_COOKIE);
  return response;
}
