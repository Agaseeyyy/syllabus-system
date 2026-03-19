import { SyllabiDataTable } from "./components/SyllabiDataTable";

export const dynamic = "force-dynamic";

export default async function Page() {
  let syllabi = [];
  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/syllabus`,
      {
        cache: "no-store",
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
    <>
      <SyllabiDataTable data={syllabi} />
    </>
  );
}
