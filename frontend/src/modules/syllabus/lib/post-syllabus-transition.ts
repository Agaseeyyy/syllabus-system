import { revalidatePath, updateTag } from "next/cache";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";

type ActionEnvelope = { ok: boolean; error?: string; payload?: unknown };

// One POST to a syllabus workflow endpoint with the standard server-action
// envelope: auth headers, API-error passthrough, caller-ordered revalidations,
// and a safe catch message. Callers must run their own requireUser() first.
// `readPayload` opts a caller into the response body; transitions that only
// need ok/error never decode (or forward) the resource JSON.
export async function postSyllabusTransition(
  id: string,
  endpoint: string,
  options: {
    body?: unknown;
    revalidatePaths: string[];
    errorMessage: string;
    readPayload?: boolean;
  },
): Promise<ActionEnvelope> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/${id}/${endpoint}`, {
      method: "POST",
      headers: await authHeaders(),
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
    if (!res.ok) return { ok: false, error: `API Error: ${res.statusText}` };
    // Every workflow transition changes syllabus-tagged views.
    updateTag("syllabus");
    for (const path of options.revalidatePaths) {
      revalidatePath(path);
    }
    if (!options.readPayload) return { ok: true };
    return { ok: true, payload: await res.json().catch(() => undefined) };
  } catch (error) {
    console.error(error);
    return { ok: false, error: options.errorMessage };
  }
}
