import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";

const DATA_DIR = path.join(process.cwd(), ".data");
const SECRET_FILE = path.join(DATA_DIR, "session.secret");

function getSigningSecret(): string {
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 16) {
    return process.env.AUTH_SECRET;
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(SECRET_FILE)) {
    return fs.readFileSync(SECRET_FILE, "utf8").trim();
  }
  const secret = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(SECRET_FILE, secret, { mode: 0o600 });
  return secret;
}

export function hashPasscode(pin: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(pin.trim(), salt, 32).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPasscode(pin: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(pin.trim(), salt, 32);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function generatePin(): string {
  return String(crypto.randomInt(1000, 9999));
}

export function generateInviteCode(): string {
  return crypto.randomBytes(4).toString("hex").toUpperCase();
}

interface SignedPayload {
  sub: string;
  role: "voter" | "admin";
  exp: number;
}

export function signToken(payload: SignedPayload): string {
  const secret = getSigningSecret();
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(data).digest("base64url");
  return `${data}.${sig}`;
}

export function verifyToken(token: string | undefined): SignedPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const secret = getSigningSecret();
  const expectedSig = crypto.createHmac("sha256", secret).update(data).digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as SignedPayload;
    if (!parsed.sub || !parsed.role || typeof parsed.exp !== "number") return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export const VOTER_COOKIE = "ff_voter_session";
export const ADMIN_COOKIE = "ff_admin_session";

export async function getVoterSession(): Promise<SignedPayload | null> {
  const store = await cookies();
  const token = store.get(VOTER_COOKIE)?.value;
  const verified = verifyToken(token);
  if (!verified || verified.role !== "voter") return null;
  return verified;
}

export async function getAdminSession(): Promise<SignedPayload | null> {
  const store = await cookies();
  const token = store.get(ADMIN_COOKIE)?.value;
  const verified = verifyToken(token);
  if (!verified || verified.role !== "admin") return null;
  return verified;
}
