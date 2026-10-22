import {
  SyllabiListPage,
  syllabiListMetadata,
} from "@/app/_components/syllabi-list-page";
import type { SyllabiListSearchParams } from "@/app/_components/syllabi-list-page";

export const metadata = syllabiListMetadata("Admin");

export default function Page({
  searchParams,
}: {
  searchParams: Promise<SyllabiListSearchParams>;
}) {
  return <SyllabiListPage searchParams={searchParams} />;
}
