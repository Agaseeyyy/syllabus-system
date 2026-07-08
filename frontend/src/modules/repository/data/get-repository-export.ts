import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/modules/auth/data/require-user";
import type { DownloadFormat } from "@/modules/syllabus/types/download";
import { API_BASE_URL } from "@/shared/config/constants";

import type {
  RepositoryExportBlob,
  GetRepositoryExportResult,
} from "@/modules/repository/types/repository-export";
import { DOCX_MIME, mimeTypeFor, filenameFromHeader } from "@/modules/repository/lib/helpers/export-helpers";

/**
 * Server-side fetch of the exported syllabus blob for a given repository entry.
 *
 * The client-side `RepositoryHeaderClient` cannot import this directly because
 * it is `"server-only"`; it invokes this through the
 * `downloadRepositoryExport` server action in `./actions`.
 */
export const getRepositoryExport = cache(
  async (
    id: string,
    format: DownloadFormat,
  ): Promise<GetRepositoryExportResult> => {
    const user = await requireUser();
    if (!user) return { ok: false, error: "Unauthorized" };

    try {
      const response = await fetch(
        `${API_BASE_URL}/v1/repository/${id}/export?format=${format}`,
        {
          headers: await headers(),
          cache: "no-store",
        },
      );

      if (!response.ok) {
        return {
          ok: false,
          error: `Failed to download archived syllabus (${response.status})`,
        };
      }

      const bytes = await response.arrayBuffer();
      const filename = filenameFromHeader(
        response.headers.get("content-disposition"),
        format,
      );

      return {
        ok: true,
        data: { bytes, filename, mimeType: mimeTypeFor(format) },
      };
    } catch (err) {
      console.error(err);
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Failed to download archived syllabus",
      };
    }
  },
);