"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { ButtonGroup } from "@/shared/components/ui/button-group";
import { Separator } from "@/shared/components/ui/separator";
import { SidebarTrigger } from "@/shared/components/ui/sidebar";
import { toast } from "sonner";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  MinusIcon,
  PlusIcon,
  SquareCenterlineDashedHorizontal,
} from "lucide-react";

import {
  RepositoryCompareDialog,
  type CompareCandidate,
} from "@/modules/repository/components/repository-compare-dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { DownloadMenu } from "@/shared/components/download/download-menu";
import type { DownloadFormat } from "@/shared/types/download";
import type { PdfViewerHandle } from "@/shared/components/pdf-viewer";
import type { Repository } from "@/modules/repository/types/repository";
import type { PdfBuffer } from "@/shared/utils/pdf-helpers";
import { downloadDocument, filenameFromHeader } from "@/shared/utils/download-document";
import { getOrdinalSuffix } from "@/shared/utils/utils";

type RepositoryWorkspaceHeaderProps = {
  id: string;
  repository: Repository;
  bufferData?: PdfBuffer;
  compareConfig?: {
    currentId: string;
    currentCourseCode?: string;
    candidates?: CompareCandidate[];
  };
  viewerRef?: React.RefObject<PdfViewerHandle | null>;
};

export function RepositoryWorkspaceHeader({
  id,
  repository,
  bufferData,
  compareConfig,
  viewerRef,
}: RepositoryWorkspaceHeaderProps) {
  const pathname = usePathname();
  const basePrefix = pathname.startsWith("/dean-staff")
    ? "/dean-staff/repository"
    : pathname.startsWith("/program-chair")
      ? "/program-chair/repository"
      : "/instructors/repository";
  const [pdfState, setPdfState] = useState({ page: 0, total: 0, scale: 1 });
  const [downloadingFormat, setDownloadingFormat] =
    useState<DownloadFormat | null>(null);

  useEffect(() => {
    const interval = setInterval(() => {
      const h = viewerRef?.current;
      if (!h) return;
      const total = h.getTotalPages();
      if (total > 0) {
        setPdfState({ page: h.getPage(), total, scale: h.getScale() });
      }
    }, 300);
    return () => clearInterval(interval);
  }, []);

  async function handleDownload(format: DownloadFormat) {
    setDownloadingFormat(format);

    try {
      await downloadDocument({
        format,
        pdfBuffer: bufferData,
        pdfFilename: `${course?.courseCode ?? repository.courseCode ?? "syllabus"}.pdf`,
        fetchDocx: async () => {
          const res = await fetch(`/pdf/repository/${id}/export?format=docx`);

          if (!res.ok) {
            const body = await res.json().catch(() => null);
            throw new Error(
              body?.error ?? "Failed to download archived syllabus",
            );
          }

          return {
            blob: await res.blob(),
            filename: filenameFromHeader(
              res.headers.get("content-disposition"),
              "syllabus.docx",
            ),
          };
        },
      });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to download archived syllabus",
      );
    } finally {
      setDownloadingFormat(null);
    }
  }

  const course = repository.course;
  const title = course?.title ?? repository.title;
  const courseCode = course?.courseCode ?? repository.courseCode;
  const metaParts = [
    repository.academicYear,
    repository.semester,
    repository.yearLevel
      ? `${repository.yearLevel}${getOrdinalSuffix(repository.yearLevel)} Year`
      : "",
  ].filter(Boolean);

  return (
    <TooltipProvider>
      <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b border-border/70 bg-background px-3 sm:px-4">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <SidebarTrigger className="-ml-1 shrink-0 text-muted-foreground hover:text-foreground" />

        {courseCode ? (
          <Badge
            variant="outline"
            className="hidden shrink-0 border-chart-3/30 bg-chart-3/10 text-chart-3 sm:inline-flex"
          >
            {courseCode}
          </Badge>
        ) : null}

        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground sm:text-base">
            {title ?? "Syllabus"}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {metaParts.join(" · ") || "Archived syllabus"}
          </p>
        </div>
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
        {pdfState.total > 0 && (
          <>
            <ButtonGroup className="hidden sm:flex">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => viewerRef?.current?.goToPrevPage()}
                disabled={pdfState.page <= 1}
                aria-label="Previous page"
              >
                <ChevronLeftIcon />
              </Button>
              <span className="flex w-12 items-center justify-center text-xs font-medium tabular-nums text-foreground">
                {pdfState.page}/{pdfState.total}
              </span>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => viewerRef?.current?.goToNextPage()}
                disabled={pdfState.page >= pdfState.total}
                aria-label="Next page"
              >
                <ChevronRightIcon />
              </Button>
            </ButtonGroup>

            <Separator
              orientation="vertical"
              className="hidden h-5 sm:block"
            />

            <ButtonGroup className="hidden sm:flex">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => viewerRef?.current?.zoomOut()}
                aria-label="Zoom out"
              >
                <MinusIcon />
              </Button>
              <span className="flex w-12 items-center justify-center text-xs font-medium tabular-nums text-foreground">
                {Math.round(pdfState.scale * 100)}%
              </span>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => viewerRef?.current?.zoomIn()}
                aria-label="Zoom in"
              >
                <PlusIcon />
              </Button>
            </ButtonGroup>

            <Separator
              orientation="vertical"
              className="hidden h-5 sm:block"
            />
          </>
        )}

        <ButtonGroup>
          {compareConfig ? (
            <Tooltip>
              <RepositoryCompareDialog
                basePrefix={basePrefix}
                currentId={compareConfig.currentId}
                currentCourseCode={compareConfig.currentCourseCode}
                candidates={compareConfig.candidates}
                trigger={
                  <TooltipTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label="Compare">
                      <SquareCenterlineDashedHorizontal className="size-4" />
                    </Button>
                  </TooltipTrigger>
                }
              />
              <TooltipContent sideOffset={8}>Compare</TooltipContent>
            </Tooltip>
          ) : null}

          <DownloadMenu
            onDownload={handleDownload}
            downloadingFormat={downloadingFormat}
            variant="icon"
          />
        </ButtonGroup>
      </div>
      </header>
    </TooltipProvider>
  );
}
