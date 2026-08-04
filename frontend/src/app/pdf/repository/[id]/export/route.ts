import { NextResponse } from "next/server";
import { headers } from "next/headers";

import type { DownloadFormat } from "@/shared/types/download";
import { API_BASE_URL } from "@/shared/lib/config/constants";
import { mimeTypeFor } from "@/modules/repository/utils/export-helpers";
import { filenameFromHeader } from "@/shared/utils/download-document";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const format = (new URL(request.url).searchParams.get("format") ??
    "pdf") as DownloadFormat;
  const headersList = await headers();

  const res = await fetch(`${API_BASE_URL}/v1/repository/${id}/export?format=${format}`, {
    headers: {
      Cookie: headersList.get("cookie") ?? "",
    },
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    return NextResponse.json(
      {
        ok: false,
        error: `Failed to download archived syllabus (${res.status}) ${text.slice(0, 300)}`,
      },
      { status: res.status },
    );
  }

  const bytes = await res.arrayBuffer();
  const filename = filenameFromHeader(
    res.headers.get("content-disposition"),
    `syllabus.${format}`,
  );

  return new NextResponse(bytes, {
    headers: {
      "Content-Type": mimeTypeFor(format),
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
