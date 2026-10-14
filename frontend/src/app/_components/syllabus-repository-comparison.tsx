"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { GitCompareArrows } from "lucide-react";

import { SyllabusDocumentView } from "@/modules/review/components/workspace/syllabus-document-view";
import {
  RepositoryCompareDialog,
  useRepositoryPreview,
  type CompareCandidate,
  type CompareSource,
} from "@/modules/repository";
import { Button } from "@/shared/components/ui/button";
import type { ActivityLog } from "@/shared/types/approval";
import type { SyllabusDraft } from "@/shared/types/syllabus";
import { usePdfPreviewBuffer } from "@/shared/hooks/use-pdf-preview-buffer";

export function SyllabusRepositoryComparison({
  syllabi,
  initialComments,
  canEdit,
  canManageSyllabus,
  compareWith,
  compareSource,
  currentCandidates,
}: {
  syllabi: SyllabusDraft;
  initialComments: ActivityLog[];
  canEdit: boolean;
  canManageSyllabus: boolean;
  compareWith?: string;
  compareSource?: CompareSource;
  currentCandidates: CompareCandidate[];
}) {
  const pathname = usePathname();
  const repositoryComparison = useRepositoryPreview(
    compareSource === "current" ? undefined : compareWith,
  );
  const currentComparison = usePdfPreviewBuffer({
    enabled: Boolean(compareWith && compareSource === "current"),
    resetKey: compareWith ?? "",
    load: async () => {
      const response = await fetch(`/pdf/syllabus/${compareWith}/preview`, {
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error(
          `Failed to load current syllabus preview (${response.status}).`,
        );
      }
      return new Uint8Array(await response.arrayBuffer());
    },
  });
  const comparison =
    compareSource === "current" ? currentComparison : repositoryComparison;
  const headerActions = (
    <div className="flex items-center gap-1">
      {compareWith ? (
        <Button asChild variant="ghost" size="sm">
          <Link href={pathname}>Exit compare</Link>
        </Button>
      ) : null}
      <RepositoryCompareDialog
        basePrefix=""
        currentId={syllabi.id}
        currentCourseCode={syllabi.course?.courseCode}
        currentCandidates={currentCandidates}
        defaultSource={compareSource ?? (compareWith ? "repository" : "current")}
        targetPath={pathname}
        trigger={
          <Button
            variant="outline"
            size="sm"
            aria-label={compareWith ? "Change syllabus comparison" : "Compare syllabi"}
          >
            <GitCompareArrows className="size-4" />
            <span className="hidden sm:inline">
              {compareWith ? "Change comparison" : "Compare syllabi"}
            </span>
          </Button>
        }
      />
    </div>
  );

  return (
    <SyllabusDocumentView
      syllabi={syllabi}
      initialComments={initialComments}
      canEdit={canEdit}
      canManageSyllabus={canManageSyllabus}
      headerActions={headerActions}
      compareBufferData={compareWith ? comparison.buffer : undefined}
      compareLoading={Boolean(compareWith && comparison.loading)}
      compareError={compareWith ? comparison.error : undefined}
      compareMode={Boolean(compareWith)}
    />
  );
}
