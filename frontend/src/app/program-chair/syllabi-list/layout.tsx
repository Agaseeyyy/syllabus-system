import { ProgramChairSidebarShell } from "@/app/_components/program-chair-sidebar-shell";
import { ProfileDialogProvider } from "@/modules/profile/components/profile-dialog-provider";
import { getProfileGate } from "@/modules/profile/lib/get-profile-gate";

type Props = {
  children: React.ReactNode;
};

export default async function SyllabusDetailLayout({ children }: Props) {
  const profile = await getProfileGate();
  return (
    <ProfileDialogProvider profile={profile}>
      <ProgramChairSidebarShell defaultOpen={false}>
        {children}
      </ProgramChairSidebarShell>
    </ProfileDialogProvider>
  );
}
