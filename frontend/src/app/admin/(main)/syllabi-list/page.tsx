import {
  SyllabiListPage,
  syllabiListMetadata,
} from "@/app/_components/syllabi-list-page";

export const metadata = syllabiListMetadata("Admin");

export default function Page() {
  return <SyllabiListPage />;
}
