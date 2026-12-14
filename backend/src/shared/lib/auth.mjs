import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { prisma } from "./db/index.js";
import { emitUserCreated } from "./auth-events.js";

const authUrl = process.env.BETTER_AUTH_URL || "http://localhost:3000";

const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
const configuredOrigins = [authUrl, ...frontendUrl.split(",")]
  .map((value) => value.trim()).filter(Boolean).map((value) => new URL(value).origin);

export const auth = betterAuth({
  baseURL: {
    allowedHosts: [
      "localhost:3000",
      "localhost:5000",
      "localhost:3001",
      "localhost:5001",
      "agatech.indevs.in",
      // Temporary Cloudflare tunnel for preview access.
      "shopping-down-daniel-hayes.trycloudflare.com",
      ...configuredOrigins.map((origin) => new URL(origin).host),
    ],
    fallback: authUrl,
  },
  basePath: "/api/auth",
  trustedOrigins: [
    "http://localhost:3000",
    "http://localhost:5000",
    "http://localhost:3001",
    "http://localhost:5001",
    ...configuredOrigins,
    "https://agatech.indevs.in",
    "http://agatech.indevs.in",
    // Temporary Cloudflare tunnel for preview access.
    "https://shopping-down-daniel-hayes.trycloudflare.com",
  ],
  database: prismaAdapter(prisma, {
    provider: "pg",
  }),
  session: {
    cookieCache: {
      enabled: true,
      strategy: "jwe",
      maxAge: 300,
    },
  },
  advanced: {
    // Single source of truth for the cookie-name prefix: true makes better-auth
    // mint `__Secure-`-prefixed session cookies. The Next frontend mirrors this
    // same AUTH_COOKIE_SECURE flag to read the encrypted session_data cache, so
    // the two services can never disagree on the cookie name. Unset means false,
    // which matches a non-secure local (http) setup.
    useSecureCookies: process.env.AUTH_COOKIE_SECURE === "true",
  },
  rateLimit: {
    enabled: process.env.NODE_ENV === "production",
    window: 60,
    max: 1000,
  },
  emailAndPassword: {
    enabled: true,
    // Accounts are created via Google OAuth or seeding only — never self-register.
    disableSignUp: true,
  },
  socialProviders: {
    google: {
      prompt: "select_account consent",
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      // gmail.send lets the notification pipeline mail through each actor's
      // own Gmail; existing sessions must re-consent before emails unlock.
      // Must be an array — better-auth spreads it into the default scopes.
      scope: ["https://www.googleapis.com/auth/gmail.send"],
      // Only access_type=offline makes Google mint a refresh token, which the
      // notification pipeline needs once the ~1h access token expires.
      accessType: "offline",
    },
  },
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "INSTRUCTOR",
        input: false,
      },
    },
  },
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          // First sign-in creates the user row. Assign that instructor's load
          // immediately instead of waiting for the weekly full sync. Scoped:
          // one roster refresh plus one subject-load request.
          try {
            await Promise.race([
              emitUserCreated(user),
              new Promise((resolve) => setTimeout(resolve, 15_000)),
            ]);
          } catch (err) {
            console.error(
              "[sias] post-signup load sync failed:",
              err?.message,
            );
          }
          return { data: user };
        },
      },
    },
    session: {
      create: {
        after: async (session) => {
          try {
            await prisma.auditLog.create({
              data: {
                actorId: session.userId,
                action: "LOGIN",
                entityType: "session",
                entityId: session.id ?? null,
                ip: session.ipAddress ?? null,
                metadata: { userAgent: session.userAgent ?? null },
              },
            });
          } catch (err) {
            console.error("[audit] login audit failed:", err?.message);
          }
          return { data: session };
        },
      },
    },
  },
});
