import type { Metadata } from "next";

import { RepositoryListView } from "@/modules/repository/components/repository-list-view";

export const metadata: Metadata = {
  title: "Repository | Admin",
  description: "View all past syllabi for reference",
};

export default function AdminRepositoryPage() {
  return <RepositoryListView />;
}
