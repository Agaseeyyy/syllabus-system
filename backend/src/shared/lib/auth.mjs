import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { prisma } from "./db/index.js";

export const auth = betterAuth({
  baseURL: {
    allowedHosts: ["agatech.indevs.in", "localhost:3000", "localhost:5000"],
    fallback: process.env.BETTER_AUTH_URL || "http://localhost:3000",
  },
  basePath: "/api/auth",
  trustedOrigins: [
    ...new Set(
      [
        ...(process.env.BETTER_AUTH_TRUSTED_ORIGINS || process.env.BETTER_AUTH_URL || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        "https://agatech.indevs.in",
        "http://localhost:3000",
      ].filter(Boolean),
    ),
  ],
  database: prismaAdapter(prisma, {
    provider: "sqlite",
  }),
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
        type: ['INSTRUCTOR', 'STAFF', 'PC', 'ADMIN'],
        required: true,
        default: 'STAFF',
        input: false,
      },
    },
  },
});
