import { Suspense } from "react";
import { notFound } from "next/navigation";
import { RepositoryWorkspace } from "@/modules/repository/components/repository-workspace";
import { RepositoryWorkspaceSkeleton } from "@/modules/repository/components/repository-workspace-skeleton";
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
    <Suspense
      key={`${id}-${compareWith ?? "single"}`}
      fallback={<RepositoryWorkspaceSkeleton compare={Boolean(compareWith)} />}
    >
      <RepositoryWorkspaceData id={id} compareWith={compareWith} />
    </Suspense>
  );
}

async function RepositoryWorkspaceData({
  id,
  compareWith,
}: {
  id: string;
  compareWith?: string;
}) {
  const [repositoryResult, previewResult, secondRepositoryResult, candidatesResult] =
    await Promise.all([
      getRepository(id),
      getRepositoryPreview(id),
      compareWith ? getRepositoryPreview(compareWith) : Promise.resolve(null),
      getRepositories(),
    ]);

  if (!repositoryResult.ok) {
    console.error(
      `Failed to load repository ${id}:`,
      repositoryResult.error,
    );
    notFound();
  }
  if (!previewResult.ok) {
    console.error(
      `Failed to load repository preview for ${id}:`,
      previewResult.error,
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
  const preview = previewResult.data;
  const secondRepository = secondRepositoryResult?.data;
  const candidates = candidatesResult.data;

  return (
    <RepositoryWorkspace
      id={id}
      repository={repository}
      bufferData={preview.buffer}
      compareBufferData={secondRepository?.buffer}
      compareConfig={{
        currentId: id,
        currentCourseCode: repository.course?.courseCode,
        candidates,
      }}
    />
  );
}
