import { NextResponse } from "next/server";
import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/config/constants";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const headersList = await headers();

  const res = await fetch(`${API_BASE_URL}/v1/curriculums/${id}`, {
    headers: {
      Cookie: headersList.get("cookie") ?? "",
    },
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text();
    return NextResponse.json(
      { ok: false, error: `Failed to fetch curriculum: ${res.status} ${text}` },
      { status: res.status },
    );
  }

  const data = await res.json();
  return NextResponse.json({ ok: true, data });
}
