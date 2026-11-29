import { ConditionalSiteHeader } from "@/shared/components/layouts/conditional-site-header";
import { ProgramChairSidebarShell } from "@/app/_components/program-chair-sidebar-shell";
import { ProfileDialogProvider } from "@/modules/profile/components/profile-dialog-provider";

type Props = {
  children: React.ReactNode;
};

export default function ProgramChairLayout({ children }: Props) {
  return (
    <ProfileDialogProvider>
      <ProgramChairSidebarShell
        header={<ConditionalSiteHeader />}
        sidebarInsetClassName="overflow-x-hidden"
      >
        {children}
      </ProgramChairSidebarShell>
    </ProfileDialogProvider>
  );
}
