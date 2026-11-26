const test = require("node:test");
const assert = require("node:assert/strict");

const {
  SiasClient,
  SiasApiError,
  apiUrl,
  withQuery,
  readAccessToken,
} = require("../src/modules/sias/client");

function response(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("the API base stays single-prefixed", () => {
  assert.equal(apiUrl("https://sias.example", "/login/"), "https://sias.example/api/login/");
  assert.equal(apiUrl("https://sias.example/", "/login/"), "https://sias.example/api/login/");
  assert.equal(apiUrl("https://sias.example/api", "/login/"), "https://sias.example/api/login/");
});

test("query values that are empty are not sent", () => {
  assert.equal(
    withQuery("https://sias.example/api/subject-load/", {
      period: "25-1",
      instructor: "",
      level: null,
    }),
    "https://sias.example/api/subject-load/?period=25-1",
  );
});

test("the raw subject load uses the /raw endpoint", async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url.endsWith("/api/login/")) return response({ accessToken: "t" });
    return response({ list: [] });
  };
  const client = new SiasClient({
    baseUrl: "https://sias.example",
    username: "svc",
    password: "secret",
    fetchImpl,
  });

  await client.getSubjectLoadRaw({
    period: "26-1",
    level: "college",
    department: "CCS",
    instructor: "AZZLER",
  });

  assert.equal(
    calls.at(-1),
    "https://sias.example/api/subject-load/raw?period=26-1&level=college&department=CCS&instructor=AZZLER",
  );
});

test("login tokens are read from the common shapes", () => {
  assert.equal(readAccessToken({ accessToken: "a" }), "a");
  assert.equal(readAccessToken({ access_token: "b" }), "b");
  assert.equal(readAccessToken({ data: { accessToken: "c" } }), "c");
  assert.equal(readAccessToken({ data: { access_token: "d" } }), "d");
  assert.equal(readAccessToken({}), null);
});

test("the client logs in once and reuses the token", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith("/api/login/")) return response({ accessToken: "token-1" });
    return response({ data: [] });
  };
  const client = new SiasClient({
    baseUrl: "https://sias.example",
    username: "svc",
    password: "secret",
    fetchImpl,
  });

  await client.getFaculties();
  await client.getFaculties();

  assert.equal(calls.filter((call) => call.url.endsWith("/api/login/")).length, 1);
  assert.equal(calls[1].init.headers.Authorization, "Bearer token-1");
  assert.equal(calls[2].init.headers.Authorization, "Bearer token-1");
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    type: "admin",
    username: "svc",
    password: "secret",
  });
});

test("a 401 re-logs in once and retries the request", async () => {
  const calls = [];
  let protectedCalls = 0;
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith("/api/login/")) {
      return response({ accessToken: `token-${calls.length}` });
    }
    protectedCalls += 1;
    if (protectedCalls === 1) return response({ error: "expired" }, 401);
    return response({ data: [] });
  };
  const client = new SiasClient({
    baseUrl: "https://sias.example",
    username: "svc",
    password: "secret",
    fetchImpl,
  });

  await client.getFaculties();
  assert.equal(calls.filter((call) => call.url.endsWith("/api/login/")).length, 2);
  assert.equal(calls.at(-1).init.headers.Authorization, "Bearer token-3");
});

test("a failed request carries its status and body", async () => {
  const fetchImpl = async (url) => {
    if (url.endsWith("/api/login/")) return response({ accessToken: "t" });
    return response({ error: "bad period" }, 400);
  };
  const client = new SiasClient({
    baseUrl: "https://sias.example",
    username: "svc",
    password: "secret",
    fetchImpl,
  });

  await assert.rejects(
    () => client.getSubjectLoad({ period: "25-9" }),
    (error) =>
      error instanceof SiasApiError &&
      error.status === 400 &&
      /bad period/.test(error.message),
  );
});

test("a login without a token fails loudly", async () => {
  const client = new SiasClient({
    baseUrl: "https://sias.example",
    username: "svc",
    password: "secret",
    fetchImpl: async () => response({ ok: true }),
  });

  await assert.rejects(() => client.login(), /without an access token/);
});

test("a timeout becomes a SiasApiError", async () => {
  const client = new SiasClient({
    baseUrl: "https://sias.example",
    username: "svc",
    password: "secret",
    fetchImpl: async () => {
      const error = new Error("aborted");
      error.name = "AbortError";
      throw error;
    },
  });

  await assert.rejects(
    () => client.getFaculties(),
    (error) => error instanceof SiasApiError && /timed out/.test(error.message),
  );
});
