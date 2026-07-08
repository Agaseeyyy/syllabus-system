import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { RepositoryDocumentViewerSkeleton } from "@/modules/repository/components/repository-document-viewer-skeleton";
import { RepositoryHeaderSkeleton } from "@/modules/repository/components/repository-header-skeleton";

export default function Loading() {
  return (
    <>
      <RepositoryHeaderSkeleton />
      <AppPageShell>
        <RepositoryDocumentViewerSkeleton />
      </AppPageShell>
    </>
  );
}
