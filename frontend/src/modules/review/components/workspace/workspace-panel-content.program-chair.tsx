'use client';

import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Checkbox } from '@/shared/components/ui/checkbox';
import { SelectableCard } from '@/shared/components/branding/selectable-card';
import { ArrowLeftIcon, MessageSquareIcon, Trash2Icon } from 'lucide-react';
import Link from 'next/link';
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

import { ActivityFeed } from '@/modules/syllabus/components/approval/activity-feed';
import { PROGRAM_CHAIR_CHECKLIST } from '@/modules/review/lib/constants';

import type { PanelContentProps } from '@/modules/review/types/workspace';

const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Pending Review',
  DRAFT: 'Draft',
  REVISION: 'Under Revision',
  APPROVED: 'Approved',
};

export function ProgramChairWorkspacePanelContent({
  id,
  status,
  comments = [],
  draftComments = [],
  onRemoveDraft,
  checkedItems,
  onToggleItem,
}: PanelContentProps) {
  return (
    <>
      <SidebarHeader className="gap-2 border-b border-border p-3">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              size="sm"
              className="-ml-1.5 w-fit text-muted-foreground"
            >
              <Link href="/program-chair/review-queue">
                <ArrowLeftIcon className="size-3.5" />
                <span className="text-xs">Back</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>

        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-foreground">
            Review Comments
          </p>
          {draftComments.length ? (
            <Badge
              variant="outline"
              className="border-chart-3/30 bg-chart-3/10 text-chart-3 px-1.5 py-0 text-xs"
            >
              {draftComments.length} staged
            </Badge>
          ) : null}
        </div>
      </SidebarHeader>

      <SidebarContent className="overflow-y-auto">
        {draftComments.length ? (
          <SidebarGroup className="p-2">
            <SidebarGroupContent className="flex flex-col gap-1.5">
              <p className="px-1 text-sm font-semibold text-foreground">
                Staged — not yet sent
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
            </SidebarGroupContent>
          </SidebarGroup>
        ) : (
          <SidebarGroup className="p-2">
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
            <SidebarGroup className="p-2">
              <SidebarGroupContent className="flex flex-col gap-1.5">
                <p className="px-1 text-sm font-semibold text-foreground">
                  Submitted
                </p>
                {comments.map((comment) => (
                  <div
                    key={comment.id}
                    className="rounded-md border border-border bg-card px-2 py-1.5"
                  >
                    <p className="text-xs font-medium text-muted-foreground">
                      Page {comment.anchorJson?.pageNumber ?? '—'}
                      {comment.anchorJson?.sectionPath
                        ? ` · ${comment.anchorJson.sectionPath}`
                        : ''}
                    </p>
                    <p className="mt-0.5 line-clamp-3 text-sm leading-snug text-foreground">
                      {comment.note ?? 'No note'}
                    </p>
                  </div>
                ))}
              </SidebarGroupContent>
            </SidebarGroup>
          </>
        ) : null}

        <SidebarSeparator />

        <SidebarGroup className="p-2">
          <SidebarGroupContent className="flex flex-col gap-2">
            <p className="px-1 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Review Checklist
            </p>
            {PROGRAM_CHAIR_CHECKLIST.map((item) => (
              <SelectableCard
                key={item.id}
                active={checkedItems.includes(item.id)}
                title={item.label}
                description={item.description}
                className="border-border bg-card hover:border-primary/40"
                badge={
                  item.badge ? (
                    <Badge
                      variant="outline"
                      className="rounded-full border-primary/30 bg-primary/10 px-2 py-0 text-xs font-semibold text-primary"
                    >
                      {item.badge}
                    </Badge>
                  ) : undefined
                }
                indicator={
                  <Checkbox
                    id={`checklist-${item.id}`}
                    checked={checkedItems.includes(item.id)}
                    onCheckedChange={() => onToggleItem(item.id)}
                    className="mt-0.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  />
                }
                onSelect={() => onToggleItem(item.id)}
              />
            ))}
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarSeparator />
      </SidebarContent>

      <SidebarFooter className="border-t border-border p-3">
        <p className="px-1 text-sm font-semibold text-foreground">Activity</p>
        {status ? (
          <p className="px-1 text-xs text-muted-foreground">
            Status:{' '}
            <span className="font-medium text-foreground">
              {STATUS_LABEL[status] ?? status}
            </span>
          </p>
        ) : null}
        {id ? <ActivityFeed id={id} /> : null}
      </SidebarFooter>
    </>
  );
}
