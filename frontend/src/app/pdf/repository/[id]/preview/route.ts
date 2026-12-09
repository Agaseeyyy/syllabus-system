import { NextResponse } from "next/server";

import { proxyUpstream } from "@/app/pdf/_proxy";
import { API_BASE_URL } from "@/shared/lib/api";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  // Staff export toggle: only an explicit "false" renders a clean preview.
  const annotations =
    new URL(request.url).searchParams.get("annotations") === "false" ? "false" : "true";

  const proxied = await proxyUpstream(
    `${API_BASE_URL}/v1/repository/${id}/preview?annotations=${annotations}`,
    {},
    (status, text) => `Failed to generate preview: ${status} ${text}`,
  );
  if (!proxied.ok) return proxied.error;

  const data = (await proxied.res.json()) as {
    buffer?: { type?: string; data?: number[] };
  };

  if (!data.buffer) {
    return NextResponse.json(
      { ok: false, error: "Preview response did not include a PDF buffer" },
      { status: 502 },
    );
  }

  const pdfBytes = new Uint8Array(data.buffer.data ?? []);
  return new NextResponse(pdfBytes, {
    headers: { "Content-Type": "application/pdf" },
  });
}
