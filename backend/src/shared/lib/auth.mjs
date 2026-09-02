import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { prisma } from "./db/index.js";

const authUrl = process.env.BETTER_AUTH_URL || "http://localhost:3000";
const authHost = (() => {
  try {
    return new URL(authUrl).host;
  } catch {
    return "localhost:3000";
  }
})();

export const auth = betterAuth({
  baseURL: {
    allowedHosts: [
      authHost,
      ...(process.env.BETTER_AUTH_ALLOWED_HOSTS || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      "localhost:3000",
      "localhost:5000",
      "agatech.indevs.in"
    ],
    fallback: authUrl,
  },
  basePath: "/api/auth",
  trustedOrigins: [
    ...new Set(
      [
        authUrl,
        ...(process.env.BETTER_AUTH_TRUSTED_ORIGINS || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        "http://localhost:3000",
        "http://localhost:5000",
        "agatech.indevs.in",
      ].filter(Boolean),
    ),
  ],
  database: prismaAdapter(prisma, {
    provider: "pg",
  }),
  rateLimit: {
    enabled: process.env.NODE_ENV === "production",
    window: 60,
    max: 1000,
  },
  emailAndPassword: {
    enabled: true,
  },
  socialProviders: {
    google: {
      prompt: "select_account consent",
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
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
