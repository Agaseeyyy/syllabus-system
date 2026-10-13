import type { Metadata } from "next";

import { RepositoryDetailView } from "@/modules/repository/components/repository-detail-view";

const DESCRIPTION = "View a syllabus saved in the repository.";

/**
 * Title metadata for the repository detail routes. They are identical apart from
 * the role suffix, so each route passes its own label; omit it for the trees
 * whose title is plainly "Repository".
 */
export function repositoryDetailMetadata(roleLabel?: string): Metadata {
  return {
    title: roleLabel ? `Repository | ${roleLabel}` : "Repository",
    description: DESCRIPTION,
  };
}

/**
 * Body of every role's repository detail route. Each tree keeps its own page for
 * its title and its own layout for the sidebar, so the id and compare-with
 * unwrapping and the view composition live here once.
 */
export async function RepositoryDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ compare?: string }>;
}) {
  const { id } = await params;
  const { compare: compareWith } = await searchParams;

  return <RepositoryDetailView id={id} compareWith={compareWith} />;
}
