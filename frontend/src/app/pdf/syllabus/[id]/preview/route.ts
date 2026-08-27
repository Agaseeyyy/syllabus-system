import { NextResponse } from "next/server";
import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/lib/api";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const headersList = await headers();

  const res = await fetch(`${API_BASE_URL}/v1/syllabus/${id}/preview-pdf`, {
    method: "GET",
    headers: {
      Cookie: headersList.get("cookie") ?? "",
    },
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    return NextResponse.json(
      { ok: false, error: `Failed to generate preview: ${res.status} ${text.slice(0, 300)}` },
      { status: res.status },
    );
  }

  const buffer = await res.arrayBuffer();
  return new NextResponse(buffer, {
    headers: { "Content-Type": "application/pdf" },
  });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const headersList = await headers();

  const res = await fetch(`${API_BASE_URL}/v1/syllabus/${id}/preview-pdf`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: headersList.get("cookie") ?? "",
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    return NextResponse.json(
      { ok: false, error: `Failed to generate preview: ${res.status} ${text.slice(0, 300)}` },
      { status: res.status },
    );
  }

  const buffer = await res.arrayBuffer();
  return new NextResponse(buffer, {
    headers: { "Content-Type": "application/pdf" },
  });
}
