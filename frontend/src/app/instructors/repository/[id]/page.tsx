import { AppPageShell } from "@/components/app-page-shell";
import { getRepositoryPreview } from "@/data/repository/get-repository-preview";
import {
  RepositoryDocumentViewer,
  RepositoryDocumentViewerSkeleton,
} from "./_components/repository-document-viewer";
import { Suspense } from "react";
import {
  RepositoryHeaderClient,
  RepositoryHeaderSkeleton,
} from "./_components/repository-header";
import { getRepositories } from "@/data/repository/get-repositories";
import { getRepository } from "@/data/repository/get-repository";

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
        <RepositoryHeader id={id}></RepositoryHeader>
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
