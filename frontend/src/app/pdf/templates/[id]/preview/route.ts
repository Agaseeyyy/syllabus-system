import { NextResponse } from "next/server";
import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/lib/api";

/**
 * Turns an upstream template-preview response into the client-facing reply:
 * a PDF body on success, or a normalised error envelope otherwise. Shared by
 * the GET and POST handlers, which differ only in how they call the backend.
 */
async function buildPreviewResponse(res: Response): Promise<NextResponse> {
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    return NextResponse.json(
      {
        ok: false,
        error: `Failed to generate preview: ${res.status} ${text.slice(0, 300)}`,
      },
      { status: res.status },
    );
  }

  const data = (await res.json()) as {
    buffer?: { type?: string; data?: number[] } | number[];
  };

  if (!data.buffer) {
    return NextResponse.json(
      { ok: false, error: "Preview response did not include a PDF buffer" },
      { status: 502 },
    );
  }

  const buf = data.buffer;
  const bytes =
    typeof buf === "object" && buf !== null && "data" in buf && Array.isArray(buf.data)
      ? buf.data
      : Array.isArray(buf)
        ? buf
        : [];
  const pdfBytes = new Uint8Array(bytes);
  return new NextResponse(pdfBytes, {
    headers: {
      "Content-Type": "application/pdf",
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}

async function callPreview(
  request: Request,
  params: Promise<{ id: string }>,
  method: "GET" | "POST",
): Promise<NextResponse> {
  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const variant = searchParams.get("variant") ?? "compiled";
    const cookie = request.headers.get("cookie") || (await headers()).get("cookie") || "";
    const isPost = method === "POST";
    const fetchHeaders: Record<string, string> = { Cookie: cookie };
    if (isPost) fetchHeaders["Content-Type"] = "application/json";

    const res = await fetch(
      `${API_BASE_URL}/v1/templates/${id}/preview?variant=${variant}`,
      {
        ...(isPost ? { method: "POST" } : undefined),
        headers: fetchHeaders,
        ...(isPost ? { body: JSON.stringify(await request.json()) } : undefined),
        cache: "no-store",
      },
    );

    return await buildPreviewResponse(res);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Internal error";
    return NextResponse.json(
      { ok: false, error: `Failed to generate preview: ${msg}` },
      { status: 500 },
    );
  }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return callPreview(request, params, "GET");
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return callPreview(request, params, "POST");
}
