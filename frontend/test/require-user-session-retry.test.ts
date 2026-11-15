// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getSession } from "@/shared/lib/auth/require-user";
import { authClient } from "@/shared/lib/auth/auth-client";

const getSessionClientMock = vi.mocked(authClient.getSession);

vi.mock("next/headers", () => ({
  headers: vi.fn().mockResolvedValue({ get: () => "" }),
}));
vi.mock("better-auth/cookies", () => ({
  getCookieCache: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/shared/lib/auth/auth-client", () => ({
  authClient: { getSession: vi.fn() },
}));
vi.mock("react", async () => {
  const actual = await vi.importActual<typeof import("react")>("react");
  return { ...actual, cache: <T,>(fn: T) => fn };
});

beforeEach(() => {
  vi.clearAllMocks();
  getSessionClientMock.mockReset();
  delete process.env.BETTER_AUTH_SECRET;
});

afterEach(() => {
  delete process.env.BETTER_AUTH_SECRET;
});

it("retries a generic fetch-failed auth lookup and returns the recovered session", async () => {
  const cause = new TypeError("network reset") as Error & { code?: string };
  cause.code = "ECONNRESET";
  const fetchFailed = new TypeError("fetch failed", { cause });
  const session = {
    session: { id: "sess-1" },
    user: { id: "faculty-1", role: "INSTRUCTOR" },
  };
  getSessionClientMock
    .mockRejectedValueOnce(fetchFailed)
    .mockResolvedValueOnce({ data: session, error: null } as never);

  await expect(getSession()).resolves.toEqual(session);
  expect(getSessionClientMock).toHaveBeenCalledTimes(2);
});

it("does not retry a rejected session", async () => {
  const authError = new Error("Invalid session");
  getSessionClientMock.mockRejectedValue(authError);

  await expect(getSession()).rejects.toBe(authError);
  expect(getSessionClientMock).toHaveBeenCalledTimes(1);
});
