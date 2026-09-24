import { ProgramChairSidebarShell } from "@/app/_components/program-chair-sidebar-shell";

type Props = {
  children: React.ReactNode;
};

export default function RepositoryDetailLayout({ children }: Props) {
  return <ProgramChairSidebarShell>{children}</ProgramChairSidebarShell>;
}
