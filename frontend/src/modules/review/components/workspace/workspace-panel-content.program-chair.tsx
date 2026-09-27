'use client';

import { Suspense, use } from 'react';

import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { ArrowLeftIcon, MessageSquareIcon, Trash2Icon } from 'lucide-react';
import Link from 'next/link';
import { PhantomSkeleton } from '@/shared/components/phantom-skeleton';
import {
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
} from '@/shared/components/ui/sidebar';

import { ActivityFeed } from '@/modules/syllabus';

import type { ActivityLog } from '@/shared/types/approval';
import type { PanelContentProps } from '@/modules/review/types/workspace';

// The page may hand the activity log over as a promise so the feed streams
// behind this boundary while the workspace shell renders first. Plain arrays
// (other workspace callers) render unchanged.
const placeholderActivityLogs: ActivityLog[] = Array.from({ length: 2 }, (_, i) => ({
  id: `activity-loading-${i}`,
  action: 'SUBMITTED',
  note: null,
  sectionPath: null,
  changes: null,
  resolvedById: null,
  createdAt: '2026-08-04T00:00:00.000Z',
}));

function ActivityFeedFromPromise({ logs }: { logs: Promise<ActivityLog[]> }) {
  return <ActivityFeed logs={use(logs)} />;
}

function ActivityFeedSection({ logs }: { logs: PanelContentProps['activity'] }) {
  if (logs instanceof Promise) {
    return (
      <Suspense
        fallback={
          <PhantomSkeleton>
            <ActivityFeed logs={placeholderActivityLogs} />
          </PhantomSkeleton>
        }
      >
        <ActivityFeedFromPromise logs={logs} />
      </Suspense>
    );
  }
  return <ActivityFeed logs={logs ?? []} />;
}

export function ProgramChairWorkspacePanelContent({
  comments = [],
  draftComments = [],
  onRemoveDraft,
  activity,
  courseCode,
  courseTitle,
}: PanelContentProps) {
  return (
    <>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size="sm" className="-ml-1.5 w-fit">
              <Link href="/program-chair/review-queue">
                <ArrowLeftIcon className="size-3.5" />
                <span className="text-xs">Back</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>

        {courseTitle ? (
          <div className="min-w-0 sm:hidden">
            <p className="truncate text-sm font-semibold text-foreground">
              {courseTitle}
            </p>
            {courseCode ? (
              <p className="truncate text-xs text-muted-foreground">
                {courseCode}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-foreground">
            Review Comments
          </p>
          {draftComments.length ? (
            <Badge variant="outline" tint="chart-3" size="sm">
              {draftComments.length} staged
            </Badge>
          ) : null}
        </div>
      </SidebarHeader>

      <SidebarContent className="overflow-y-auto">
        {draftComments.length ? (
          <SidebarGroup>
            <SidebarGroupContent>
              <div className="flex flex-col gap-1.5">
                <p className="px-1 text-sm font-semibold text-foreground">
                  Staged, not yet sent
                </p>
                {draftComments.map((draft) => (
                <div
                  key={draft.id}
                  className="flex items-start justify-between gap-2 rounded-md border border-chart-3/30 bg-chart-3/10 px-2 py-1.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-chart-3">
                      Page {draft.anchor.pageNumber}
                      {draft.anchor.sectionPath
                        ? ` · ${draft.anchor.sectionPath}`
                        : ''}
                    </p>
                    <p className="mt-0.5 line-clamp-3 text-sm leading-snug text-foreground">
                      {draft.message}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-6 shrink-0"
                    onClick={() => onRemoveDraft?.(draft.id)}
                    disabled={!onRemoveDraft}
                    aria-label="Remove staged comment"
                  >
                    <Trash2Icon className="size-3" />
                  </Button>
                </div>
                ))}
              </div>
            </SidebarGroupContent>
          </SidebarGroup>
        ) : (
          <SidebarGroup>
            <SidebarGroupContent>
              <p className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
                <MessageSquareIcon className="size-3 shrink-0" />
                Select text in the document to add a comment. Comments send
                together when you finish reviewing.
              </p>
            </SidebarGroupContent>
          </SidebarGroup>
        )}

        {comments.length ? (
          <>
            <SidebarSeparator />
            <SidebarGroup>
              <SidebarGroupContent>
                <div className="flex flex-col gap-1.5">
                  <p className="px-1 text-sm font-semibold text-foreground">
                    Submitted
                  </p>
                  {comments
                    .filter((comment) => comment.anchorJson)
                    .map((comment) => (
                  <div
                    key={comment.id}
                    className="rounded-md border border-border bg-card px-2 py-1.5"
                  >
                    <p className="text-xs font-medium text-muted-foreground">
                      Page {comment.anchorJson?.pageNumber ?? "N/A"}
                      {comment.anchorJson?.sectionPath
                        ? ` · ${comment.anchorJson.sectionPath}`
                        : ''}
                    </p>
                    <p className="mt-0.5 line-clamp-3 text-sm leading-snug text-foreground">
                      {comment.note ?? 'No note'}
                    </p>
                  </div>
                    ))}
                </div>
              </SidebarGroupContent>
            </SidebarGroup>
          </>
        ) : null}

        <SidebarSeparator />
      </SidebarContent>

      <SidebarFooter>
        <p className="px-1 text-sm font-semibold text-foreground">Activity</p>
        <ActivityFeedSection logs={activity} />
      </SidebarFooter>
    </>
  );
}
