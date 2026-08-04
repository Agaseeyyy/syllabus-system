import { headers } from "next/headers";

export function authHeaders() {
  return headers().then((h) => ({
    "Content-Type": "application/json",
    Cookie: h.get("cookie") ?? "",
  }));
}
