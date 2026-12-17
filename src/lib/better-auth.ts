import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { nextCookies } from "better-auth/next-js";
import { username } from "better-auth/plugins";
import { getSigningSecret } from "./auth";
import { getRawDb } from "./db";

export const auth = betterAuth({
  database: getRawDb(),
  secret: process.env.BETTER_AUTH_SECRET || getSigningSecret(),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
  },
  plugins: [username(), nextCookies()],
});

const globalForAuth = globalThis as unknown as {
  __ffBetterAuthMigrated?: Promise<void>;
};

export async function ensureBetterAuthMigrated(): Promise<void> {
  if (!globalForAuth.__ffBetterAuthMigrated) {
    globalForAuth.__ffBetterAuthMigrated = (async () => {
      const { toBeCreated, toBeAdded, runMigrations } = await getMigrations(auth.options);
      if (toBeCreated.length > 0 || toBeAdded.length > 0) {
        await runMigrations();
      }
    })();
  }
  await globalForAuth.__ffBetterAuthMigrated;
}
