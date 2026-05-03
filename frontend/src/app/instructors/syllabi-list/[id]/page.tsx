import { API_BASE_URL } from "@/lib/contants";
import { DraftSyllabusLayout } from "./components/DraftSyllabusLayout";
import {
  transformContentsToBlocks,
  transformStructureToSidebar,
} from "@/utils/syllabus.utils";

export const metadata = {
  title: "Draft Syllabus",
  description: "Draft and edit your syllabus content",
};

// ─── Page — pure Server Component ─────────────────────────────────────────────
// State and overlays live in DraftSyllabusLayout (uses Suspense around URL sync).

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  try {
    const res = await fetch(`${API_BASE_URL}/api/v1/syllabus/${id}`);
    if (!res.ok) {
      throw new Error(`API Error: ${res.statusText}`);
    }

    const json = await res.json();

    const sidebar = transformStructureToSidebar({
      structure: json.template.structure,
    });
    const blocks = transformContentsToBlocks({
      contents: json.contents,
      structure: json.template.structure,
    });

    const syllabi = {
      id: json.id,
      status: json.status,
      contents: blocks,
      course: json.courses,
      contentsSidebar: sidebar,
    };

    return <DraftSyllabusLayout syllabi={syllabi} />;
  } catch (error) {
    console.error(error);
    const syllabi = {
      contents: {},
      contentsSidebar: [],
      course: { courseCode: "—", title: "Syllabus" },
    };

    return <DraftSyllabusLayout syllabi={syllabi} />;
  }
}
