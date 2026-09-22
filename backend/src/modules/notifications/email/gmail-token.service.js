"use strict";

const { OAuth2Client } = require("google-auth-library");
const { prisma } = require("../../../shared/lib/db");

const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
const EXPIRY_SKEW_MS = 60 * 1000;

/**
 * Return a valid Gmail access token for the user, refreshing and persisting
 * the rotated token when needed. Returns null (never throws on missing
 * consent) when the user has no usable Google account with gmail.send scope.
 */
async function getFreshGmailToken(userId) {
  const account = await prisma.account.findFirst({
    where: { userId, providerId: "google" },
    select: {
      id: true,
      accessToken: true,
      accessTokenExpiresAt: true,
      refreshToken: true,
      scope: true,
    },
  });

  if (!account) return null;
  // better-auth persists Account.scope comma-joined; older rows may be space-joined.
  const grantedScopes = (account.scope || "").split(/[ ,]+/);
  if (!grantedScopes.includes(GMAIL_SEND_SCOPE)) {
    return null;
  }

  if (
    account.accessToken &&
    account.accessTokenExpiresAt &&
    account.accessTokenExpiresAt.getTime() > Date.now() + EXPIRY_SKEW_MS
  ) {
    return account.accessToken;
  }

  // Access token is spent (or within the skew window) — only a refresh token
  // can revive it. Sessions minted before access_type=offline end up here.
  if (!account.refreshToken) return null;

  const oauth2 = new OAuth2Client(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
  );
  oauth2.setCredentials({ refresh_token: account.refreshToken });

  const { tokens } = await oauth2.refreshAccessToken();
  await prisma.account.update({
    where: { id: account.id },
    data: {
      accessToken: tokens.access_token ?? null,
      accessTokenExpiresAt: tokens.expiry_date
        ? new Date(tokens.expiry_date)
        : null,
    },
  });

  return tokens.access_token ?? null;
}

module.exports = { getFreshGmailToken, GMAIL_SEND_SCOPE };
