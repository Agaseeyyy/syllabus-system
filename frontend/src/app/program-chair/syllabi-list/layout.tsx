import { ProgramChairSidebarShell } from "@/app/_components/program-chair-sidebar-shell";
import { ProfileDialogProvider } from "@/modules/profile/components/profile-dialog-provider";

type Props = {
  children: React.ReactNode;
};

export default function SyllabusDetailLayout({ children }: Props) {
  return (
    <ProfileDialogProvider>
      <ProgramChairSidebarShell defaultOpen={false}>
        {children}
      </ProgramChairSidebarShell>
    </ProfileDialogProvider>
  );
}
