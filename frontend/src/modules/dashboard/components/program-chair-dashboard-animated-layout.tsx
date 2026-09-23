import type { ReactNode } from "react";

interface DashboardAnimatedLayoutProps {
  repositoryCard: ReactNode;
  complianceCard: ReactNode;
  facultyCard: ReactNode;
  revisionsTable: ReactNode;
}

export function ProgramChairDashboardAnimatedLayout({
  repositoryCard,
  complianceCard,
  facultyCard,
  revisionsTable,
}: DashboardAnimatedLayoutProps) {
  return (
    <div className="flex flex-col gap-4">
      <div>{repositoryCard}</div>

      <div className="grid grid-cols-1 gap-4 @xl/main:grid-cols-2">
        {complianceCard}
        {facultyCard}
      </div>

      <div>{revisionsTable}</div>
    </div>
  );
}
