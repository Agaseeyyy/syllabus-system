import { redirect } from "next/navigation";

export default function AdminApiKeysPage() {
  redirect("/admin/settings?tab=ai");
}
