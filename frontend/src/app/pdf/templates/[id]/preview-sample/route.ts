import { NextResponse } from "next/server";
import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/lib/api";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = await request.json();
  const headersList = await headers();

  const res = await fetch(
    `${API_BASE_URL}/v1/templates/${id}/preview-sample`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: headersList.get("cookie") ?? "",
      },
      body: JSON.stringify(body),
      cache: "no-store",
    },
  );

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
    headers: {
      "Content-Type": "application/pdf",
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
