"use server";

import { headers } from "next/headers";
import { Agent, setGlobalDispatcher } from "undici";
import { requireUser } from "@/shared/lib/auth/require-user";

// Allow generous timeout for AI extraction and mapping operations
try {
  setGlobalDispatcher(new Agent({ headersTimeout: 1800000, bodyTimeout: 1800000 }));
} catch (_) {}

export async function importSyllabusAction(formData: FormData) {
  await requireUser();

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return {
      success: false,
      error: "File is required",
    };
  }

  const backendUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

  try {
    const cookieHeader = (await headers()).get("cookie") ?? "";
    const response = await fetch(`${backendUrl}/api/v1/syllabus/import`, {
      method: "POST",
      headers: {
        Cookie: cookieHeader,
      },
      body: formData,
    });

    if (!response.ok) {
      const txt = await response.text().catch(() => response.statusText);
      let msg = txt;
      try {
        const json = JSON.parse(txt);
        msg = json.error || json.message || txt;
      } catch {}
      return {
        success: false,
        error: msg || "Import failed",
      };
    }

    const data = await response.json().catch(() => ({}));
    if (data && (data.ok === false || data.success === false)) {
      return {
        success: false,
        error: data.message || data.error || "Import failed",
      };
    }
    return {
      success: true,
      data,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      error: message || "Network error occurred during import",
    };
  }
}
