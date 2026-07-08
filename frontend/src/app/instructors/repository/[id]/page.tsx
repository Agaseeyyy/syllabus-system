import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { RepositoryDocumentViewer } from "@/modules/repository/components/repository-document-viewer";
import { RepositoryDocumentViewerSkeleton } from "@/modules/repository/components/repository-document-viewer-skeleton";
import { RepositoryHeaderClient } from "@/modules/repository/components/repository-header";
import { RepositoryHeaderSkeleton } from "@/modules/repository/components/repository-header-skeleton";
import { getRepository } from "@/modules/repository/data/get-repository";
import { getRepositoryPreview } from "@/modules/repository/data/get-repository-preview";
import { getRepositories } from "@/modules/repository/data/get-repositories";

export default async function RepositoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ compare?: string }>;
}) {
  const { id } = await params;
  const { compare: compareWith } = await searchParams;

  return (
    <>
      <Suspense fallback={<RepositoryHeaderSkeleton />}>
        <RepositoryHeader id={id} />
      </Suspense>
      <AppPageShell>
        <Suspense
          key={`${id}-${compareWith ?? "single"}`}
          fallback={
            <RepositoryContentSkeleton compare={Boolean(compareWith)} />
          }
        >
          <DraftRepositoryPage
            id={id}
            compareWith={compareWith ? compareWith : undefined}
          />
        </Suspense>
      </AppPageShell>
    </>
  );
}

function RepositoryContentSkeleton({ compare }: { compare: boolean }) {
  return <RepositoryDocumentViewerSkeleton compare={compare} />;
}

async function DraftRepositoryPage({
  id,
  compareWith,
}: {
  id: string;
  compareWith?: string;
}) {
  const [repositoryResult, secondRepositoryResult, candidatesResult] =
    await Promise.all([
      getRepositoryPreview(id),
      compareWith ? getRepositoryPreview(compareWith) : Promise.resolve(null),
      getRepositories(),
    ]);

  if (!repositoryResult.ok) {
    console.error(
      `Failed to load repository preview for ${id}:`,
      repositoryResult.error,
    );
    notFound();
  }
  if (secondRepositoryResult && !secondRepositoryResult.ok) {
    console.error(
      `Failed to load repository preview for compare target ${compareWith}:`,
      secondRepositoryResult.error,
    );
    notFound();
  }
  if (!candidatesResult.ok) {
    console.error(
      "Failed to load repository candidates:",
      candidatesResult.error,
    );
    notFound();
  }

  const repository = repositoryResult.data;
  const secondRepository = secondRepositoryResult?.data;
  const candidates = candidatesResult.data;

  return (
    <>
      {compareWith ? (
        <RepositoryDocumentViewer
          bufferData={repository.buffer}
          compareBufferData={secondRepository?.buffer}
          compareConfig={{
            currentId: id,
            currentCourseCode: repository.course?.courseCode,
            candidates,
          }}
        />
      ) : (
        <RepositoryDocumentViewer
          bufferData={repository.buffer}
          compareConfig={{
            currentId: id,
            currentCourseCode: repository.course?.courseCode,
            candidates,
          }}
        />
      )}
    </>
  );
}

async function RepositoryHeader({ id }: { id: string }) {
  const result = await getRepository(id);
  if (!result.ok) {
    console.error(
      `Failed to load repository ${id}:`,
      result.error,
    );
    notFound();
  }
  const repository = result.data;

  return <RepositoryHeaderClient id={id} repository={repository} />;
}
