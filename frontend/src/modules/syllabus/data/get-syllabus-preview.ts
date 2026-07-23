import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { API_BASE_URL } from "@/shared/config/constants";
import type { PdfBuffer } from "@/modules/repository/utils/pdf-helpers";

export type GetSyllabusPreviewResult =
  | { ok: true; data: PdfBuffer }
  | { ok: false; error: string };

/**
 * Generates the real syllabus template as a PDF by calling the backend
 * preview-pdf endpoint with the syllabus contents. Returns a PDF buffer
 * suitable for `createPdfUrl`.
 */
export const getSyllabusPreview = cache(
  async (id: string, contents: unknown): Promise<GetSyllabusPreviewResult> => {
    try {
      const incoming = await headers();
      const requestHeaders: Record<string, string> = {};
      incoming.forEach((value, key) => {
        requestHeaders[key] = value;
      });
      requestHeaders["Content-Type"] = "application/json";

      const response = await fetch(
        `${API_BASE_URL}/v1/syllabus/${id}/preview-pdf`,
        {
          method: "POST",
          headers: requestHeaders,
          body: JSON.stringify({ contents }),
          cache: "no-store",
        },
      );

      if (!response.ok) {
        const detail = await response.text().catch(() => response.statusText);
        return {
          ok: false,
          error: `Failed to generate preview: ${response.status} ${detail.slice(0, 300)}`,
        };
      }

      const data = new Uint8Array(await response.arrayBuffer());
      return { ok: true, data };
    } catch (err) {
      console.error(err);
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Network error",
      };
    }
  },
);
