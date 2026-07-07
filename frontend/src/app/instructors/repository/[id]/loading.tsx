import { AppPageShell } from "@/shared/components/app-page-shell";
import { RepositoryDocumentViewerSkeleton } from "@/modules/repository/components/RepositoryDocumentViewerSkeleton";
import { RepositoryHeaderSkeleton } from "@/modules/repository/components/RepositoryHeader";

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
