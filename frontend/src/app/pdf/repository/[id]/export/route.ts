import { NextResponse } from "next/server";

import { proxyUpstream } from "@/app/pdf/_proxy";
import type { DownloadFormat } from "@/shared/types/download";
import { API_BASE_URL } from "@/shared/lib/api";
import { mimeTypeFor } from "@/modules/repository/utils/export-helpers";
import { filenameFromHeader } from "@/shared/utils/download-document";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const searchParams = new URL(request.url).searchParams;
  const format = (searchParams.get("format") ?? "pdf") as DownloadFormat;
  // Staff export toggle: only an explicit "false" turns the highlights off.
  const annotations = searchParams.get("annotations") === "false" ? "false" : "true";

  const proxied = await proxyUpstream(
    `${API_BASE_URL}/v1/repository/${id}/export?format=${format}&annotations=${annotations}`,
    {},
    (status, text) =>
      `Failed to download repository syllabus (${status}) ${text}`,
  );
  if (!proxied.ok) return proxied.error;

  const bytes = await proxied.res.arrayBuffer();
  const filename = filenameFromHeader(
    proxied.res.headers.get("content-disposition"),
    `syllabus.${format}`,
  );

  return new NextResponse(bytes, {
    headers: {
      "Content-Type": mimeTypeFor(format),
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
