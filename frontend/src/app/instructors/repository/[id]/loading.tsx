import { AppPageShell } from "@/components/app-page-shell";
import { RepositoryDocumentViewerSkeleton } from "./_components/repository-document-viewer";
import { RepositoryHeaderSkeleton } from "./_components/repository-header";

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
