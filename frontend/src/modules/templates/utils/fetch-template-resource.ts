import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/lib/api";

type TemplateResourceBody = {
  fontFamily?: unknown;
  structure?: unknown;
  lockedFields?: unknown;
  defaultFields?: unknown;
  fileHasStructure?: unknown;
};

export type FetchTemplateResourceResult =
  | { ok: true; data: TemplateResourceBody }
  | { ok: false; error: string };

// Callers must run requireUser() before invoking this, so an auth redirect
// is never swallowed by the network-error catch below.
export async function fetchTemplateResource(
  templateId: string,
  resource: "font" | "structure",
): Promise<FetchTemplateResourceResult> {
  try {
    const response = await fetch(
      `${API_BASE_URL}/v1/templates/${templateId}/${resource}`,
      {
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
        cache: "no-store",
      },
    );

    if (!response.ok) {
      return { ok: false, error: `Failed to fetch ${resource}` };
    }

    const data: TemplateResourceBody = await response.json();
    return { ok: true, data };
  } catch (err) {
    console.error(`Error fetching template ${resource}:`, err);
    return { ok: false, error: "Network error" };
  }
}
