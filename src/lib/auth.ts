import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cookies, headers } from "next/headers";

export function getDataDir(): string {
  if (process.env.DATA_DIR) {
    if (!fs.existsSync(process.env.DATA_DIR)) {
      fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
    }
    return process.env.DATA_DIR;
  }
  const localDir = path.join(process.cwd(), ".data");
  if (!process.env.VERCEL) {
    try {
      if (!fs.existsSync(localDir)) {
        fs.mkdirSync(localDir, { recursive: true });
      }
      fs.accessSync(localDir, fs.constants.W_OK);
      return localDir;
    } catch {
      // Fall back to tmpdir on read-only serverless filesystems
    }
  }
  const tmpDir = path.join(os.tmpdir(), "forma-data");
  if (!fs.existsSync(tmpDir)) {
    fs.mkdirSync(tmpDir, { recursive: true });
  }
  return tmpDir;
}

export function getSigningSecret(): string {
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 16) {
    return process.env.AUTH_SECRET;
  }
  const secretFile = path.join(getDataDir(), "session.secret");
  if (fs.existsSync(secretFile)) {
    return fs.readFileSync(secretFile, "utf8").trim();
  }
  const secret = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(secretFile, secret, { mode: 0o600 });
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
  name?: string;
  email?: string;
  username?: string;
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
  try {
    const { auth, ensureBetterAuthMigrated } = await import("./better-auth");
    await ensureBetterAuthMigrated();
    const baSession = await auth.api.getSession({ headers: await headers() });
    if (baSession?.user) {
      const user = baSession.user as {
        id: string;
        name?: string;
        email?: string;
        username?: string | null;
      };
      return {
        sub: user.id,
        role: "admin",
        exp: Date.now() + 1000 * 60 * 60 * 24,
        name: user.name,
        email: user.email,
        username: user.username ?? undefined,
      };
    }
  } catch {
    // Fall back to legacy signed admin cookie if Better Auth check fails
  }

  const store = await cookies();
  const token = store.get(ADMIN_COOKIE)?.value;
  const verified = verifyToken(token);
  if (!verified || verified.role !== "admin") return null;
  return verified;
}
