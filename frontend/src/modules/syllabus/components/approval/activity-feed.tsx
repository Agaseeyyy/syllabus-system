"use client";

import { useEffect, useState } from "react";

import { fetchActivity } from "@/modules/syllabus/actions/approval.action";
import { ActivityTimeline } from "@/modules/syllabus/components/approval/activity-timeline";

export function ActivityFeed({ id }: { id: string }) {
  const [logs, setLogs] = useState<ReturnType<typeof fetchActivity> extends Promise<infer T> ? T : never>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchActivity(id)
      .then((data) => {
        if (active) setLogs(data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return (
      <p className="px-1 py-4 text-sm text-muted-foreground">Loading activity…</p>
    );
  }

  return <ActivityTimeline logs={logs} />;
}
