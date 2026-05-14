import type { Metadata } from "next";
import { headers } from "next/headers";
import { SyllabiDataTable } from "./components/SyllabiDataTable";
import { AppPageShell } from "@/components/app-page-shell";

export const metadata: Metadata = {
  title: "Syllabi List",
  description: "List of syllabi",
};

export const dynamic = "force-dynamic";

export default async function Page() {
  let syllabi = [];
  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/syllabus`,
      {
        cache: "no-store",
        headers: await headers(),
      },
    );
    if (!res.ok) {
      throw new Error(`API error ${res.status}`);
    }
    syllabi = await res.json();
  } catch (err) {
    console.error(err);
  }

  return (
    <AppPageShell>
      <SyllabiDataTable data={syllabi} />
    </AppPageShell>
  );
}
