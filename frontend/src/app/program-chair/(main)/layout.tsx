import { ConditionalSiteHeader } from "@/shared/components/layouts/conditional-site-header";
import { ProgramChairSidebarShell } from "@/app/_components/program-chair-sidebar-shell";
import { ProfileDialogProvider } from "@/modules/profile/components/profile-dialog-provider";
import { getProfileGate } from "@/modules/profile/lib/get-profile-gate";

type Props = {
  children: React.ReactNode;
};

export default async function ProgramChairLayout({ children }: Props) {
  const profile = await getProfileGate();
  return (
    <ProfileDialogProvider profile={profile}>
      <ProgramChairSidebarShell
        header={<ConditionalSiteHeader />}
        sidebarInsetClassName="overflow-x-hidden"
      >
        {children}
      </ProgramChairSidebarShell>
    </ProfileDialogProvider>
  );
}
