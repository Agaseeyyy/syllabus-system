"use strict";

const TOKEN_MAX_AGE_MS = 25 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 20_000;

class SiasApiError extends Error {
  constructor(message, { status = 0, body = null, url = null } = {}) {
    super(message);
    this.name = "SiasApiError";
    this.status = status;
    this.body = body;
    this.url = url;
  }
}

function readConfig(env = process.env) {
  return {
    baseUrl: (env.SIAS_API_BASE_URL || "").trim(),
    username: (env.SIAS_API_USERNAME || "").trim(),
    password: env.SIAS_API_PASSWORD || "",
    type: (env.SIAS_API_TYPE || "admin").trim(),
    department: (env.SIAS_DEPARTMENT || "CCS").trim(),
    level: (env.SIAS_LEVEL || "college").trim(),
    timeoutMs: Number(env.SIAS_API_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS,
  };
}

function assertConfigured(config) {
  const missing = [
    ["SIAS_API_BASE_URL", config.baseUrl],
    ["SIAS_API_USERNAME", config.username],
    ["SIAS_API_PASSWORD", config.password],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);
  if (missing.length > 0) {
    throw new Error(
      `SIAS is not configured. Set ${missing.join(", ")} in the backend environment.`,
    );
  }
}

function apiUrl(baseUrl, path) {
  const base = baseUrl.replace(/\/+$/, "");
  const prefix = base.endsWith("/api") ? "" : "/api";
  return `${base}${prefix}${path.startsWith("/") ? path : `/${path}`}`;
}

function withQuery(url, query = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const serialized = params.toString();
  return serialized ? `${url}?${serialized}` : url;
}

function readAccessToken(payload) {
  if (!payload || typeof payload !== "object") return null;
  return (
    payload.accessToken ??
    payload.access_token ??
    payload.token ??
    payload.data?.accessToken ??
    payload.data?.access_token ??
    null
  );
}

class SiasClient {
  constructor({
    baseUrl,
    username,
    password,
    type = "admin",
    fetchImpl = globalThis.fetch,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    now = () => Date.now(),
  } = {}) {
    this.baseUrl = (baseUrl || "").trim();
    this.username = (username || "").trim();
    this.password = password || "";
    this.type = type || "admin";
    this.fetchImpl = fetchImpl;
    this.timeoutMs = timeoutMs;
    this.now = now;
    this.token = null;
    this.tokenAt = 0;
  }

  static fromEnv(env = process.env) {
    const config = readConfig(env);
    assertConfigured(config);
    return new SiasClient(config);
  }

  async login() {
    const payload = await this.request("/login/", {
      method: "POST",
      auth: false,
      body: {
        type: this.type,
        username: this.username,
        password: this.password,
      },
    });
    const token = readAccessToken(payload);
    if (!token) {
      throw new SiasApiError("SIAS login succeeded without an access token.", {
        body: payload,
      });
    }
    this.token = token;
    this.tokenAt = this.now();
    return token;
  }

  async getToken() {
    if (this.token && this.now() - this.tokenAt < TOKEN_MAX_AGE_MS) {
      return this.token;
    }
    return this.login();
  }

  async request(path, { method = "GET", query, body, auth = true } = {}) {
    const url = withQuery(apiUrl(this.baseUrl, path), query);
    const send = async (token) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        return await this.fetchImpl(url, {
          method,
          headers: {
            Accept: "application/json",
            ...(body ? { "Content-Type": "application/json" } : {}),
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }
    };

    let token = auth ? await this.getToken() : null;
    let response;
    try {
      response = await send(token);
    } catch (error) {
      if (error?.name === "AbortError") {
        throw new SiasApiError(`SIAS request timed out after ${this.timeoutMs}ms.`, {
          url,
        });
      }
      throw error;
    }

    // The token expires after 30 idle minutes. One re-login is enough.
    // A second 401 is a configuration problem, not a race.
    if (response.status === 401 && auth) {
      this.token = null;
      token = await this.login();
      response = await send(token);
    }

    const text = await response.text();
    let payload = null;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = text;
      }
    }

    if (!response.ok) {
      const detail =
        typeof payload === "string"
          ? payload.slice(0, 300)
          : payload?.error || payload?.message || "";
      throw new SiasApiError(
        `SIAS ${method} ${path} failed (${response.status})${detail ? `: ${detail}` : ""}`,
        { status: response.status, body: payload, url },
      );
    }

    return payload;
  }

  async getAccountInfo() {
    return this.request("/user-account/");
  }

  async getFaculties() {
    return this.request("/faculties/");
  }

  async getClassList({ period, students = false } = {}) {
    return this.request("/class-list", {
      query: { period, students: students ? "true" : undefined },
    });
  }

  async getSubjectLoad({ period, level, department, instructor } = {}) {
    return this.request("/subject-load/", {
      query: { period, level, department, instructor },
    });
  }

  async getSubjectLoadRaw({ period, level, department, instructor } = {}) {
    return this.request("/subject-load/raw", {
      query: { period, level, department, instructor },
    });
  }

  async getCourses() {
    return this.request("/courses/");
  }

  async getSections() {
    return this.request("/sections/");
  }

  async getClassSchedules({ period, class: classCode } = {}) {
    return this.request("/class-schedules/", {
      query: { period, class: classCode },
    });
  }
}

module.exports = {
  SiasClient,
  SiasApiError,
  readConfig,
  assertConfigured,
  apiUrl,
  withQuery,
  readAccessToken,
  TOKEN_MAX_AGE_MS,
};
