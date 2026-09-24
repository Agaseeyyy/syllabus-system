import type { Metadata } from "next";

import { RepositoryDetailView } from "@/modules/repository/components/repository-detail-view";

export const metadata: Metadata = {
  title: "Repository | Program Chair",
  description: "View an archived syllabus record.",
};

export default async function RepositoryDetailPage({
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
