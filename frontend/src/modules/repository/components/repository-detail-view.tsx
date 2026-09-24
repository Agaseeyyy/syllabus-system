import { Suspense } from "react";
import { notFound } from "next/navigation";

import { RepositoryWorkspace } from "./repository-workspace";
import { RepositoryWorkspaceSkeleton } from "./repository-workspace-skeleton";
import { RepositoryErrorState } from "./repository-error-state";
import { getRepository } from "../data/get-repository";
import { getRepositories } from "../data/get-repositories";

// Presentation shared by every role's repository/[id] route. The role pages stay
// thin (guard + metadata) because the record view is identical across roles.
export function RepositoryDetailView({
  id,
  compareWith,
}: {
  id: string;
  compareWith?: string;
}) {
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
    console.error(`Failed to load repository ${id}:`, repositoryResult.error);
    notFound();
  }
  if (!candidatesResult.ok) {
    console.error(
      "Failed to load repository candidates:",
      candidatesResult.error,
    );
    return (
      <RepositoryErrorState
        description="The comparison list could not be loaded. Please try again."
      />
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
