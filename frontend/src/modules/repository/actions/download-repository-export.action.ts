"use server";

import type { DownloadFormat } from "@/modules/syllabus/components/draft/download-menu";
import { getRepositoryExport } from "@/modules/repository/data/get-repository-export";

/**
 * Server action wrapper around `getRepositoryExport`. The header component is
 * a client component, so it cannot import the server-only data function
 * directly; it invokes this action instead.
 *
 * Returns a typed result with base64-encoded bytes so the payload survives the
 * server -> client serialization boundary.
 */
export type DownloadRepositoryExportResult =
  | {
      ok: true;
      data: { base64: string; filename: string; mimeType: string };
    }
  | { ok: false; error: string };

export async function downloadRepositoryExport(
  id: string,
  format: DownloadFormat,
): Promise<DownloadRepositoryExportResult> {
  const result = await getRepositoryExport(id, format);
  if (!result.ok) return result;

  const { bytes, filename, mimeType } = result.data;

  // Encode the ArrayBuffer as base64 so it can cross the server/client RPC boundary.
  const view = new Uint8Array(bytes);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < view.length; i += chunkSize) {
    binary += String.fromCharCode(
      ...view.subarray(i, Math.min(i + chunkSize, view.length)),
    );
  }
  const base64 =
    typeof btoa === "function"
      ? btoa(binary)
      : Buffer.from(binary, "binary").toString("base64");

  return { ok: true, data: { base64, filename, mimeType } };
}
