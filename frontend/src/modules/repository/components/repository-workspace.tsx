"use client";

import { useRef } from "react";

import type { PdfViewerHandle } from "@/shared/components/pdf-viewer";
import type { CompareCandidate } from "@/modules/repository/components/repository-compare-dialog";
import type { Repository } from "@/modules/repository/types/repository";
import { useRepositoryPreview } from "@/modules/repository/hooks/use-repository-preview";
import { RepositoryWorkspaceHeader } from "./repository-workspace-header";
import { RepositoryDocumentViewer } from "@/shared/components/document-viewer/repository-document-viewer";
import { RepositoryErrorState } from "./repository-error-state";

type RepositoryWorkspaceProps = {
  id: string;
  repository: Repository;
  compareWith?: string;
  compareConfig?: {
    currentId: string;
    currentCourseCode?: string;
    candidates?: CompareCandidate[];
  };
};

export function RepositoryWorkspace({
  id,
  repository,
  compareWith,
  compareConfig,
}: RepositoryWorkspaceProps) {
  const viewerRef = useRef<PdfViewerHandle>(null);

  const {
    buffer: bufferData,
    error,
    loading,
  } = useRepositoryPreview(id);
  const { buffer: compareBufferData } = useRepositoryPreview(compareWith);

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
        {error && !bufferData ? (
          <div className="flex w-full items-start justify-center overflow-auto p-8">
            <RepositoryErrorState description={error} />
          </div>
        ) : (
          <RepositoryDocumentViewer
            bufferData={bufferData}
            compareBufferData={compareBufferData}
            compare={Boolean(compareWith)}
            isLoading={loading}
            error={error}
            viewerRef={viewerRef}
          />
        )}
      </div>
    </div>
  );
}
