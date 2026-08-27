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

export default async function PublicSyllabusPage({ params }: Props) {
  const { token } = await params;
  const syllabus = await getPublicSyllabus(token);

  if (!syllabus) {
    notFound();
  }

  const pdfDownloadUrl = `/api/v1/syllabus/public/${token}/pdf`;

  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-neutral-950 text-foreground flex flex-col">
      {/* Public Header */}
      <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur-md px-4 sm:px-8 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <div className="rounded-lg bg-primary/10 p-2 text-primary border border-primary/20 shrink-0">
            <FileText className="size-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-primary text-primary-foreground">
                {syllabus.courseCode}
              </span>
              <h1 className="text-sm font-semibold truncate text-foreground">
                {syllabus.title}
              </h1>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5 truncate">
              {syllabus.programName || syllabus.curriculumName ? `${syllabus.programName || syllabus.curriculumName} • ` : ""}
              AY {syllabus.academicYear} • {syllabus.semester}
              {syllabus.units ? ` • ${syllabus.units} Units` : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto">
          <a
            href={pdfDownloadUrl}
            download
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-3.5 py-1.5 text-xs font-medium hover:bg-primary/90 transition-colors shadow-xs"
          >
            <Download className="size-3.5" />
            <span>Download PDF</span>
          </a>
        </div>
      </header>

      {/* PDF Document Container */}
      <main className="flex-1 flex flex-col p-2 sm:p-6 max-w-6xl w-full mx-auto">
        <div className="flex-1 w-full rounded-xl border bg-card shadow-xs overflow-hidden flex flex-col min-h-[82vh]">
          <iframe
            src={`${pdfDownloadUrl}#toolbar=1&navpanes=0`}
            title={`${syllabus.courseCode} Syllabus`}
            className="w-full flex-1 border-0 min-h-[82vh]"
          />
        </div>
      </main>
    </div>
  );
}
