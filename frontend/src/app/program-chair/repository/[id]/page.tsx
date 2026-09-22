import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { RepositoryWorkspace } from "@/modules/repository/components/repository-workspace";
import { RepositoryWorkspaceSkeleton } from "@/modules/repository/components/repository-workspace-skeleton";
import { RepositoryErrorState } from "@/modules/repository/components/repository-error-state";
import { getRepository } from "@/modules/repository/data/get-repository";
import { getRepositories } from "@/modules/repository/data/get-repositories";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export const metadata: Metadata = {
  title: "Repository | Program Chair",
  description: "View an archived syllabus record.",
};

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
  const [repositoryResult, candidatesResult] = await Promise.all([
    getRepository(id),
    getRepositories(),
  ]);

  if (!repositoryResult.ok) {
    console.error(
      `Failed to load repository ${id}:`,
      repositoryResult.error,
    );
    notFound();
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
  const candidates = candidatesResult.data.items;

  return (
    <RepositoryWorkspace
      id={id}
      repository={repository}
      compareWith={compareWith}
      compareConfig={{
        currentId: id,
        currentCourseCode: repository.course?.courseCode,
        candidates,
      }}
    />
  );
}
