import { Suspense } from "react";
import { AppPageShell } from "@/shared/components/app-page-shell";
import { RepositoryDocumentViewer } from "@/modules/repository/components/RepositoryDocumentViewer";
import { RepositoryDocumentViewerSkeleton } from "@/modules/repository/components/RepositoryDocumentViewerSkeleton";
import {
  RepositoryHeaderClient,
  RepositoryHeaderSkeleton,
} from "@/modules/repository/components/RepositoryHeader";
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
  const [repository, secondRepository, candidates] = await Promise.all([
    getRepositoryPreview(id),
    compareWith ? getRepositoryPreview(compareWith) : null,
    getRepositories(),
  ]);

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
  const repository = await getRepository(id);

  return <RepositoryHeaderClient id={id} repository={repository} />;
}
