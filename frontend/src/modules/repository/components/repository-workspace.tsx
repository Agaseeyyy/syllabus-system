"use client";

import { useRef } from "react";

import type { PdfViewerHandle } from "@/shared/components/pdf-viewer";
import type { PdfBuffer } from "@/shared/utils/pdf-helpers";
import type { CompareCandidate } from "@/modules/repository/components/repository-compare-dialog";
import type { Repository } from "@/modules/repository/types/repository";
import { RepositoryWorkspaceHeader } from "./repository-workspace-header";
import { RepositoryDocumentViewer } from "@/shared/components/document-viewer/repository-document-viewer";

type RepositoryWorkspaceProps = {
  id: string;
  repository: Repository;
  bufferData?: PdfBuffer;
  compareBufferData?: PdfBuffer;
  compareConfig?: {
    currentId: string;
    currentCourseCode?: string;
    candidates: CompareCandidate[];
  };
};

export function RepositoryWorkspace({
  id,
  repository,
  bufferData,
  compareBufferData,
  compareConfig,
}: RepositoryWorkspaceProps) {
  const viewerRef = useRef<PdfViewerHandle>(null);

  return (
    <div className="flex h-svh flex-col overflow-hidden bg-background">
      <RepositoryWorkspaceHeader
        id={id}
        repository={repository}
        bufferData={bufferData}
        compareConfig={compareConfig}
        viewerRef={viewerRef}
      />
      <div className="flex min-h-0 flex-1">
        <RepositoryDocumentViewer
          bufferData={bufferData}
          compareBufferData={compareBufferData}
          viewerRef={viewerRef}
        />
      </div>
    </div>
  );
}
