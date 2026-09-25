import "server-only";

import type { ActivityLog } from "@/shared/types/approval";

import { fetchSyllabusActivityList } from "./fetch-syllabus-activity-list";

export async function getComments(id: string): Promise<ActivityLog[]> {
  return fetchSyllabusActivityList(id, "comments");
}
