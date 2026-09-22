import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Download, FileText, AlertCircle } from "lucide-react";
import { API_BASE_URL } from "@/shared/lib/api";

type Props = {
  params: Promise<{ token: string }>;
};

type PublicSyllabusData = {
  courseCode: string;
  title: string;
  units: number | null;
  academicYear: string;
  semester: string;
  yearLevel: number | null;
  curriculumName?: string;
  programName?: string;
  updatedAt: string;
  pdfUrl: string;
};

async function getPublicSyllabus(token: string): Promise<PublicSyllabusData | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/public/${token}`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json.resources || null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const syllabus = await getPublicSyllabus(token);
  if (!syllabus) {
    return {
      title: "Syllabus Not Found",
      description: "The requested syllabus could not be found or is not publicly available.",
    };
  }
  return {
    title: `${syllabus.courseCode} - ${syllabus.title} | Syllabus`,
    description: `Official course syllabus for ${syllabus.courseCode} (${syllabus.title}), AY ${syllabus.academicYear} ${syllabus.semester}.`,
  };
}

import { PublicSyllabusDocumentViewer } from "@/modules/syllabus/components/public-syllabus-document-viewer";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export default async function PublicSyllabusPage({ params }: Props) {
  const { token } = await params;
  const syllabus = await getPublicSyllabus(token);

  if (!syllabus) {
    notFound();
  }

  const pdfDownloadUrl = `/api/v1/syllabus/public/${token}/pdf`;

  return (
    <PublicSyllabusDocumentViewer
      pdfUrl={pdfDownloadUrl}
      courseCode={syllabus.courseCode}
      title={syllabus.title}
      programOrCurriculum={syllabus.programName || syllabus.curriculumName}
      academicYear={syllabus.academicYear}
      semester={syllabus.semester}
      units={syllabus.units}
    />
  );
}
