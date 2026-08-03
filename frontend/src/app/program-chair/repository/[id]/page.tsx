import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { RepositoryWorkspace } from "@/modules/repository/components/repository-workspace";
import { RepositoryWorkspaceSkeleton } from "@/modules/repository/components/repository-workspace-skeleton";
import { RepositoryErrorState } from "@/modules/repository/components/repository-error-state";
import { getRepository } from "@/modules/repository/data/get-repository";
import { getRepositoryPreview } from "@/modules/repository/data/get-repository-preview";
import { getRepositories } from "@/modules/repository/data/get-repositories";

export const metadata: Metadata = {
  title: "Repository | Program Chair",
  description: "View an archived syllabus record.",
};

function isBufferEmpty(buffer: unknown): boolean {
  if (!buffer) return true;
  if (Array.isArray(buffer)) return buffer.length === 0;
  if (typeof buffer === "object" && "data" in (buffer as Record<string, unknown>)) {
    const data = (buffer as { data: ArrayLike<number> }).data;
    return !data || data.length === 0;
  }
  return false;
}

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
  if (!previewResult.ok || isBufferEmpty(previewResult.data.buffer)) {
    console.error(
      previewResult.ok
        ? `Repository preview buffer is empty for ${id}:`
        : `Failed to load repository preview for ${id}:`,
      previewResult.ok ? null : previewResult.error,
    );
    return (
      <RepositoryErrorState description="The document preview is missing or temporarily unavailable." />
    );
  }
  if (secondRepositoryResult && !secondRepositoryResult.ok) {
    console.error(
      `Failed to load repository preview for compare target ${compareWith}:`,
      secondRepositoryResult.error,
    );
    return (
      <RepositoryErrorState description="The comparison document preview is missing or temporarily unavailable." />
    );
  }
  if (!candidatesResult.ok) {
    console.error(
      "Failed to load repository candidates:",
      candidatesResult.error,
    );
    return (
      <RepositoryErrorState description="The comparison list could not be loaded. Please try again." />
    );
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