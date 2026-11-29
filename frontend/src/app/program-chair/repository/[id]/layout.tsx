import { ProgramChairSidebarShell } from "@/app/_components/program-chair-sidebar-shell";
import { ProfileDialogProvider } from "@/modules/profile/components/profile-dialog-provider";

type Props = {
  children: React.ReactNode;
};

export default function RepositoryDetailLayout({ children }: Props) {
  return (
    <ProfileDialogProvider>
      <ProgramChairSidebarShell>{children}</ProgramChairSidebarShell>
    </ProfileDialogProvider>
  );
}
