"use server";

import { updateTag } from "next/cache";
import { headers } from "next/headers";
import { API_BASE_URL } from "@/shared/lib/api";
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
  if (!file.name.toLowerCase().endsWith(".docx") || file.type === "application/pdf") {
    return {
      success: false,
      error: "Only .docx files are allowed.",
    };
  }

  const cookieHeader = (await headers()).get("cookie") ?? "";
  try {
    const response = await fetch(`${API_BASE_URL}/v1/syllabus/import`, {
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
