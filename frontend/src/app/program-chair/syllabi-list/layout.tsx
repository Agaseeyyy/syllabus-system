import { ProgramChairSidebarShell } from "@/app/_components/program-chair-sidebar-shell";

type Props = {
  children: React.ReactNode;
};

export default function SyllabusDetailLayout({ children }: Props) {
  return (
    <ProgramChairSidebarShell defaultOpen={false}>
      {children}
    </ProgramChairSidebarShell>
  );
}
