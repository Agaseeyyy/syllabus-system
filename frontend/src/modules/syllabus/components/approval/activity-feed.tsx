"use client";

import { ActivityTimeline } from "@/modules/syllabus/components/approval/activity-timeline";
import type { ActivityLog } from "@/shared/types/approval";

export function ActivityFeed({ logs }: { logs: ActivityLog[] }) {
  return <ActivityTimeline logs={logs} />;
}
