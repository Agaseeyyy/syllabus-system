export const API_BASE_URL =
  typeof window !== "undefined"
    ? "/api"
    : (process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:5000") + "/api";
