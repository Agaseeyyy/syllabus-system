import { revalidatePath, revalidateTag, updateTag } from "next/cache";
import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/lib/api";
import { REVALIDATE_PATHS } from "@/modules/templates/lib/constants";
import { parseApiErrors } from "@/modules/templates/utils/api-errors";

/** Union-shaped result returned by the template create/update actions. */
export type TemplateActionResult = {
  success?: boolean;
  structure?: unknown;
  lockedFields?: Record<string, unknown>;
  templateId?: string;
  errors?: Record<string, unknown>;
  formData?: Record<string, unknown>;
};

type TemplateResource = {
  id?: string;
  structure?: unknown;
  lockedFields?: Record<string, unknown>;
};

type SubmitTemplateFileResult =
  | { ok: true; resource: TemplateResource }
  | { ok: false; result: TemplateActionResult };

/**
 * Shared multipart upload tail for the template create/update actions: posts
 * the name/description/file form to the given path, revalidates the template
 * listings on success, and returns the parsed `resource` for the caller to map.
 * On any failure it returns the finished action result object so the callers
 * only differ in their success mapping and validation.
 *
 * Callers must run `requireUser()` and validate their own form before invoking.
 */
export async function submitTemplateFile(params: {
  method: "POST" | "PUT";
  path: string;
  name: string;
  description: string | undefined;
  file: File;
  failureMessage: string;
  raw: Record<string, unknown>;
}): Promise<SubmitTemplateFileResult> {
  const apiFormData = new FormData();
  apiFormData.append("name", params.name);
  apiFormData.append("description", params.description || "");
  apiFormData.append("file", params.file);

  try {
    const response = await fetch(
      `${API_BASE_URL}${params.path}`,
      {
        method: params.method,
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
        body: apiFormData,
      },
    );

    if (!response.ok) {
      return {
        ok: false,
        result: {
          success: false,
          errors: await parseApiErrors(response, params.failureMessage),
          formData: params.raw,
        },
      };
    }

    const responseData = await response.json();
    // updateTag gives the actor read-your-own-writes on the tagged template
    // reads; the "max" profile lets other sessions converge in the background.
    updateTag("templates");
    revalidateTag("templates", "max");
    for (const path of REVALIDATE_PATHS) revalidatePath(path);

    return { ok: true, resource: responseData.resource };
  } catch (err) {
    console.error("Network error:", err);
    return {
      ok: false,
      result: {
        success: false,
        errors: {
          network: ["Network error. Check your connection and try again."],
          formData: params.raw,
        },
      },
    };
  }
}
