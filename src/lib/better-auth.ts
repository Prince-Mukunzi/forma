import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { nextCookies } from "better-auth/next-js";
import { username } from "better-auth/plugins";
import { getSigningSecret } from "./auth";
import { getPgPool, getSqliteDb } from "./db-adapter";

function resolveBaseUrl(): string {
  if (process.env.BETTER_AUTH_URL) return process.env.BETTER_AUTH_URL;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }
  return "http://localhost:3000";
}

function resolveTrustedOrigins(): string[] {
  const origins = new Set<string>(["http://localhost:3000", "https://*.vercel.app"]);
  if (process.env.BETTER_AUTH_URL) origins.add(process.env.BETTER_AUTH_URL);
  if (process.env.VERCEL_URL) origins.add(`https://${process.env.VERCEL_URL}`);
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    origins.add(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
  }
  return Array.from(origins);
}

export const auth = betterAuth({
  database: getPgPool() ?? getSqliteDb(),
  baseURL: resolveBaseUrl(),
  trustedOrigins: resolveTrustedOrigins(),
  secret: process.env.BETTER_AUTH_SECRET || getSigningSecret(),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
  },
  session: {
    cookieCache: {
      enabled: true,
      maxAge: 60 * 60 * 24 * 7,
    },
  },
  plugins: [username(), nextCookies()],
});

const globalForAuth = globalThis as unknown as {
  __ffBetterAuthMigrated?: Promise<void>;
};

export async function ensureBetterAuthMigrated(): Promise<void> {
  if (!globalForAuth.__ffBetterAuthMigrated) {
    globalForAuth.__ffBetterAuthMigrated = (async () => {
      try {
        const { toBeCreated, toBeAdded, runMigrations } = await getMigrations(auth.options);
        if (toBeCreated.length > 0 || toBeAdded.length > 0) {
          await runMigrations();
        }
      } catch (err) {
        globalForAuth.__ffBetterAuthMigrated = undefined;
        throw err;
      }
    })();
  }
  await globalForAuth.__ffBetterAuthMigrated;
}
