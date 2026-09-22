import { AdminSidebar } from "@/shared/components/layouts/sidebar-admin";
import { SidebarInset, SidebarProvider } from "@/shared/components/ui/sidebar";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

type Props = {
  children: React.ReactNode;
};

export default function TemplateWorkspaceLayout({ children }: Props) {
  return (
    <SidebarProvider defaultOpen={false}>
      <AdminSidebar />
      <SidebarInset className="overflow-hidden">{children}</SidebarInset>
    </SidebarProvider>
  );
}
