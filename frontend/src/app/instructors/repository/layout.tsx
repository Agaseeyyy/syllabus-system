import { InstructorSidebar } from "@/shared/components/layouts/sidebar-instructor";
import { ProfileDialogProvider } from "@/modules/profile/components/profile-dialog-provider";
import { getProfileGate } from "@/modules/profile/lib/get-profile-gate";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

export default async function CreateRepositoryLayout({ children }: Props) {
  const profile = await getProfileGate();
  return (
    <ProfileDialogProvider profile={profile}>
      <SidebarProvider>
        <InstructorSidebar />
        <SidebarInset className="overflow-hidden">{children}</SidebarInset>
      </SidebarProvider>
    </ProfileDialogProvider>
  );
}
