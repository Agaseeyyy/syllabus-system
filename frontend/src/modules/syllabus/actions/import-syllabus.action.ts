"use server";

import { updateTag } from "next/cache";
import { headers } from "next/headers";
import { requireUser } from "@/shared/lib/auth/require-user";

export async function importSyllabusAction(formData: FormData) {
  await requireUser();

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return {
      success: false,
      error: "Select a file to import.",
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
      signal: AbortSignal.timeout(1800000),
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
        error: msg || "Could not import syllabus. Try again.",
      };
    }

    const data = await response.json().catch(() => ({}));
    if (data && (data.ok === false || data.success === false)) {
      return {
        success: false,
        error: data.message || data.error || "Could not import syllabus. Try again.",
      };
    }
    updateTag("syllabus");
    return {
      success: true,
      data,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      error: message || "Network error during import. Check your connection and try again.",
    };
  }
}
