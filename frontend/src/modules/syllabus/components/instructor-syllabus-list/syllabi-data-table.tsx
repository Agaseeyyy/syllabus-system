"use client";

import { useCallback, useMemo, useState, useActionState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { RowSelectionState } from "@tanstack/react-table";
import { ArchiveIcon } from "lucide-react";

import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { ConfirmDeleteDialog } from "@/shared/components/feedback/confirm-delete-dialog";
import { useActionFeedback } from "@/shared/hooks/use-action-feedback";
import { useDebouncedSearch } from "@/shared/hooks/use-debounced-search";
import { buildQueueHref } from "@/shared/lib/queue-href";
import { queuePaginationProps } from "@/shared/lib/queue-pagination";
import { deleteSyllabus } from "@/modules/syllabus/actions/delete-syllabus.action";
import { addToRepository } from "@/modules/syllabus/actions/add-to-repository.action";
import {
  ContextMenuContent,
  ContextMenuItems,
} from "@/shared/components/ui/context-menu";
import { useSyllabusDetailHref } from "@/shared/hooks/use-syllabus-detail-href";
import { RepositoryCompareDialog } from "@/modules/repository";
import type { CompareCandidate } from "@/modules/repository";

import { SyllabiDataTableToolbar } from "./syllabi-data-table-toolbar";
import type { Template } from "@/shared/types/template";
import {
  useSyllabiColumns,
  getSyllabusActionItems,
  copySyllabusPublicShareLink,
} from "@/modules/syllabus/hooks/use-syllabi-columns";
import type { InstructorSyllabus } from "@/modules/syllabus/types/instructor-syllabus";
import type { ProgramPlanOption } from "@/modules/syllabus/types/program-plan";
import type {
  SyllabiListState,
  SyllabiSortField,
} from "@/modules/syllabus/types/syllabi-list";
import { SYLLABI_DEFAULT_SORT } from "@/modules/syllabus/types/syllabi-list";

type SyllabiDataTableProps = {
  data: InstructorSyllabus[];
  total: number;
  page: number;
  pageSize: number;
  counts: { mine: number; all: number };
  academicYears: string[];
  semesters: string[];
  query: SyllabiListState;
  templates: Template[];
  programPlans: ProgramPlanOption[];
  currentUserId: string;
};

export function SyllabiDataTable({
  data,
  total,
  page,
  pageSize,
  counts,
  academicYears,
  semesters,
  query,
  templates,
  programPlans,
  currentUserId,
}: SyllabiDataTableProps) {
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [idsToDelete, setIdsToDelete] = useState<string[]>([]);
  const [archiveDialogOpen, setArchiveDialogOpen] = useState(false);
  const [idsToArchive, setIdsToArchive] = useState<string[]>([]);
  const [compareTarget, setCompareTarget] = useState<InstructorSyllabus | null>(null);
  const currentPath = usePathname();
  const router = useRouter();
  const detailHref = useSyllabusDetailHref();

  // Every filter, sort, and page change is a server navigation; the URL stays
  // the single source of truth so its cache entry is the only list state.
  const buildHref = useCallback(
    (overrides: Record<string, string | undefined>) =>
      buildQueueHref(currentPath, {
        scope: query.scope === "all" ? "all" : undefined,
        q: query.q || undefined,
        status: query.status === "all" ? undefined : query.status,
        ay: query.academicYear || undefined,
        semester: query.semester || undefined,
        sort: query.sort === SYLLABI_DEFAULT_SORT ? undefined : query.sort,
        page: undefined,
        ...overrides,
      }),
    [currentPath, query],
  );

  const pushHref = useCallback(
    (overrides: Record<string, string | undefined>) => {
      setRowSelection({});
      router.push(buildHref(overrides));
    },
    [buildHref, router],
  );

  const [queryDraft, setQueryDraft] = useDebouncedSearch(query.q, pushHref);

  const compareCandidates = useMemo<CompareCandidate[]>(
    () =>
      data.map((item) => ({
        id: item.id,
        courseCode: item.courses.courseCode,
        title: item.courses.title,
        academicYear: item.academicYear,
        semester: item.semester,
      })),
    [data],
  );

  function handleDeleteClick(id: string) {
    setIdsToDelete([id]);
    setDeleteDialogOpen(true);
  }

  function handleArchiveClick(id: string) {
    setIdsToArchive([id]);
    setArchiveDialogOpen(true);
  }

  const handleCompareClick = useCallback(
    (syllabus: InstructorSyllabus) => setCompareTarget(syllabus),
    [],
  );

  function handleStatusChange(value: string) {
    pushHref({ status: value === "all" ? undefined : value });
  }

  function handleAyFilterChange(value: string) {
    pushHref({ ay: value });
  }

  function handleSemesterChange(value: string) {
    pushHref({ semester: value });
  }

  const handleSort = useCallback(
    (field: SyllabiSortField) => {
      const [currentField, currentDirection] = query.sort.split(":");
      const direction =
        currentField === field
          ? currentDirection === "asc"
            ? "desc"
            : "asc"
          : field === "lastModified"
            ? "desc"
            : "asc";
      pushHref({ sort: `${field}:${direction}` });
    },
    [query.sort, pushHref],
  );

  function handleBulkDeleteClick() {
    const selectedIds = Object.keys(rowSelection)
      .map(Number)
      .map((index) => data[index])
      .filter((item): item is InstructorSyllabus => item?.creatorId === currentUserId)
      .map((item) => item.id);
    if (!selectedIds.length) return;
    setIdsToDelete(selectedIds);
    setDeleteDialogOpen(true);
  }

  async function handleDeleteAction() {
    await deleteSyllabus(idsToDelete);
    setRowSelection({});
    setDeleteDialogOpen(false);
    router.refresh();
  }

  const [archiveState, archiveAction, isArchiving] = useActionState(
    addToRepository,
    undefined,
  );

  useActionFeedback({
    state: archiveState,
    successMessage: "Added syllabus to repository.",
    onSuccess: () => router.refresh(),
    onSettled: () => setArchiveDialogOpen(false),
  });

  const columns = useSyllabiColumns({
    currentUserId,
    sort: query.sort,
    onSort: handleSort,
    onDeleteClick: handleDeleteClick,
    onArchiveClick: handleArchiveClick,
    onCompare: handleCompareClick,
  });

  const syllabusHandlers = useMemo(
    () => ({
      onView: (syllabus: InstructorSyllabus) => router.push(detailHref(syllabus.id)),
      onEdit: (syllabus: InstructorSyllabus) =>
        router.push(detailHref(syllabus.id, { edit: true })),
      onEditOrView: (syllabus: InstructorSyllabus) =>
        router.push(
          detailHref(syllabus.id, {
            edit: syllabus.status === "DRAFT" || syllabus.status === "REVISION",
          }),
        ),
      onSharePublic: (syllabus: InstructorSyllabus) =>
        copySyllabusPublicShareLink(syllabus.id),
      onArchiveClick: handleArchiveClick,
      onDeleteClick: handleDeleteClick,
      onCompare: handleCompareClick,
    }),
    [router, detailHref, handleCompareClick],
  );

  const emptyLabel = query.q
    ? "No syllabi match your search."
    : query.scope === "mine"
      ? "You have no syllabi for the selected filters."
      : "No syllabi found for the selected filters.";

  return (
    <>
      <div className="flex flex-col gap-4">
        <DataTableCard
          headerContent={
            <SyllabiDataTableToolbar
              query={query}
              counts={counts}
              academicYears={academicYears}
              semesters={semesters}
              searchQuery={queryDraft}
              onSearchChange={setQueryDraft}
              buildHref={buildHref}
              onStatusChange={handleStatusChange}
              onAyFilterChange={handleAyFilterChange}
              onSemesterChange={handleSemesterChange}
              rowSelectionCount={Object.keys(rowSelection).length}
              onBulkDeleteClick={handleBulkDeleteClick}
              currentPath={currentPath}
              templates={templates}
              programPlans={programPlans}
            />
          }
        >
          <DataTable
            columns={columns}
            data={data}
            emptyLabel={emptyLabel}
            paginationLabel={(start, end, count) =>
              `Showing ${start}-${end} of ${count} syllabi`
            }
            rowCount={total}
            rowSelection={rowSelection}
            onRowSelectionChange={setRowSelection}
            isRowSelectable={(row) => row.creatorId === currentUserId}
            {...queuePaginationProps(page, pageSize, pushHref)}
            onRowClick={(row) => {
              router.push(detailHref(row.original.id));
            }}
            renderRowContextMenu={(row) => (
              <ContextMenuContent className="w-48">
                <ContextMenuItems
                  items={getSyllabusActionItems(row.original, syllabusHandlers, currentUserId)}
                />
              </ContextMenuContent>
            )}
          />
        </DataTableCard>
      </div>

      {compareTarget ? (
        <RepositoryCompareDialog
          basePrefix=""
          currentId={compareTarget.id}
          currentCourseCode={compareTarget.courses.courseCode}
          currentCandidates={compareCandidates}
          defaultSource="current"
          targetPath={detailHref(compareTarget.id)}
          open
          onOpenChange={(open) => {
            if (!open) setCompareTarget(null);
          }}
        />
      ) : null}

      <ConfirmDeleteDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        title={
          idsToDelete.length > 1
            ? `Delete ${idsToDelete.length} syllabi?`
            : "Delete syllabus?"
        }
        description={
          idsToDelete.length > 1
            ? `Delete ${idsToDelete.length} syllabi? This action cannot be undone.`
            : "Delete this syllabus? This action cannot be undone."
        }
        formAction={handleDeleteAction}
      />

      <ConfirmDeleteDialog
        open={archiveDialogOpen}
        onOpenChange={(open) => {
          // Keep the dialog up while the archive action is in flight so the
          // pending submit (and its result feedback) can't be dismissed.
          if (isArchiving && !open) return;
          setArchiveDialogOpen(open);
        }}
        title="Add to repository?"
        description="Archive the selected syllabus into the repository. The syllabus will be available for reference and revision."
        confirmText="Add to Repository"
        pendingText="Adding…"
        formAction={archiveAction}
        icon={<ArchiveIcon className="size-5" />}
        variant="default"
      >
        {idsToArchive.map((id) => (
          <input key={id} type="hidden" name="ids" value={id} />
        ))}
      </ConfirmDeleteDialog>
    </>
  );
}
