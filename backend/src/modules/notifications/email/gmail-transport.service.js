"use strict";

const GMAIL_SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";

function encodeHeader(value) {
  return /^[\x20-\x7E]*$/.test(value)
    ? value
    : `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

/**
 * Send one plain-text email through the actor's own mailbox via the Gmail
 * API — the sanctioned endpoint for the gmail.send scope. SMTP XOAUTH2 on
 * smtp.gmail.com is deliberately not used: the CSPC Workspace rejects
 * API-issued tokens there with 535 BadCredentials, while the API accepts
 * them. Throws on failure; the outbox owns retries.
 */
async function sendGmailText({ fromName, fromEmail, accessToken, to, subject, text }) {
  const message = [
    `From: ${encodeHeader(fromName || fromEmail)} <${fromEmail}>`,
    `To: ${to.join(", ")}`,
    `Subject: ${encodeHeader(subject)}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(text, "utf8").toString("base64"),
  ].join("\r\n");

  const res = await fetch(GMAIL_SEND_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ raw: Buffer.from(message, "utf8").toString("base64url") }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Gmail API ${res.status}: ${body.slice(0, 200)}`);
  }
  return (await res.json()).id;
}

module.exports = { sendGmailText };
