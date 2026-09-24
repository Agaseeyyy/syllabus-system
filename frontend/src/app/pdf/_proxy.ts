import { headers } from "next/headers";
import { NextResponse } from "next/server";

type ProxyResult =
  | { ok: true; res: Response }
  | { ok: false; error: NextResponse };

/**
 * Shared plumbing for the app/pdf proxy routes: forwards the caller's cookie to
 * the backend, disables caching, and turns a non-2xx into the uniform
 * `{ ok: false, error }` envelope the client expects. Each route supplies its
 * own failureMessage so the shared code carries no per-route wording; the
 * success body stays in the route because the three replies genuinely differ
 * (attachment vs nested-buffer JSON vs raw PDF).
 */
export async function proxyUpstream(
  url: string,
  init: RequestInit,
  failureMessage: (status: number, body: string) => string,
): Promise<ProxyResult> {
  const headersList = await headers();

  const res = await fetch(url, {
    ...init,
    headers: {
      ...init.headers,
      Cookie: headersList.get("cookie") ?? "",
    },
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    return {
      ok: false,
      error: NextResponse.json(
        { ok: false, error: failureMessage(res.status, text.slice(0, 300)) },
        { status: res.status },
      ),
    };
  }

  return { ok: true, res };
}
