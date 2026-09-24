import { NextResponse } from "next/server";

import { proxyUpstream } from "@/app/pdf/_proxy";
import { API_BASE_URL } from "@/shared/lib/api";

const FAILURE = (status: number, text: string) =>
  `Failed to generate preview: ${status} ${text}`;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  const proxied = await proxyUpstream(
    `${API_BASE_URL}/v1/syllabus/${id}/preview-pdf`,
    { method: "GET" },
    FAILURE,
  );
  if (!proxied.ok) return proxied.error;

  const buffer = await proxied.res.arrayBuffer();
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

  const proxied = await proxyUpstream(
    `${API_BASE_URL}/v1/syllabus/${id}/preview-pdf`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    FAILURE,
  );
  if (!proxied.ok) return proxied.error;

  const buffer = await proxied.res.arrayBuffer();
  return new NextResponse(buffer, {
    headers: { "Content-Type": "application/pdf" },
  });
}
