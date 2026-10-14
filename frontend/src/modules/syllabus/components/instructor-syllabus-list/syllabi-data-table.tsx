"use client";

import { useCallback, useMemo, useState, useActionState, useDeferredValue } from "react";
import { usePathname, useRouter } from "next/navigation";
import { RowSelectionState } from "@tanstack/react-table";
import { ArchiveIcon } from "lucide-react";

import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { ConfirmDeleteDialog } from "@/shared/components/feedback/confirm-delete-dialog";
import { useActionFeedback } from "@/shared/hooks/use-action-feedback";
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
import type {
  InstructorSyllabus,
  InstructorSyllabusStatus,
} from "@/modules/syllabus/types/instructor-syllabus";
import type { CurriculumOption } from "@/modules/syllabus/types/curriculum";

export function SyllabiDataTable({
  data: initialData,
  templates,
  curricula,
  currentUserId,
}: {
  data: InstructorSyllabus[];
  templates: Template[];
  curricula: CurriculumOption[];
  currentUserId: string;
}) {
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [statusFilter, setStatusFilter] = useState<
    "all" | InstructorSyllabusStatus
  >("all");
  const [ayFilter, setAyFilter] = useState("all");
  const [mySyllabiOnly, setMySyllabiOnly] = useState(false);
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 8,
  });
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [idsToDelete, setIdsToDelete] = useState<string[]>([]);
  const [archiveDialogOpen, setArchiveDialogOpen] = useState(false);
  const [idsToArchive, setIdsToArchive] = useState<string[]>([]);
  const [compareTarget, setCompareTarget] = useState<InstructorSyllabus | null>(null);
  const currentPath = usePathname();
  const router = useRouter();
  const detailHref = useSyllabusDetailHref();

  const academicYears = useMemo(
    () =>
      Array.from(
        new Set(
          initialData
            .map((item) => item.academicYear)
            .filter((year): year is string => Boolean(year)),
        ),
      ),
    [initialData],
  );

  const compareCandidates = useMemo<CompareCandidate[]>(
    () =>
      initialData.map((item) => ({
        id: item.id,
        courseCode: item.courses.courseCode,
        title: item.courses.title,
        academicYear: item.academicYear,
        semester: item.semester,
      })),
    [initialData],
  );

  const filteredData = useMemo(() => {
    let result = initialData;

    if (mySyllabiOnly) {
      result = result.filter(
        (item) =>
          item.creatorId === currentUserId ||
          item.instructors.some((instructor) => instructor.id === currentUserId),
      );
    }

    if (deferredSearch.trim()) {
      const q = deferredSearch.toLowerCase();
      result = result.filter(
        (item) =>
          item.courses.courseCode.toLowerCase().includes(q) ||
          item.courses.title.toLowerCase().includes(q),
      );
    }

    if (statusFilter !== "all") {
      result = result.filter((item) => item.status === statusFilter);
    }

    if (ayFilter !== "all") {
      result = result.filter((item) => item.academicYear === ayFilter);
    }

    return result;
  }, [initialData, currentUserId, mySyllabiOnly, deferredSearch, statusFilter, ayFilter]);

  function handleSearchChange(value: string) {
    setSearch(value);
    setRowSelection({});
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }

  function handleStatusChange(value: string) {
    setStatusFilter(value as "all" | InstructorSyllabusStatus);
    setRowSelection({});
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }

  function handleAyFilterChange(value: string) {
    setAyFilter(value);
    setRowSelection({});
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }

  function handleMySyllabiChange() {
    setMySyllabiOnly((current) => !current);
    setRowSelection({});
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }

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

  function handleBulkDeleteClick() {
    const selectedIndices = Object.keys(rowSelection).map(Number);
    const selectedIds = selectedIndices
      .map((index) => filteredData[index])
      .filter((item) => item?.creatorId === currentUserId)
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

  return (
    <>
      <div className="flex flex-col gap-4">
        <DataTableCard
          headerContent={
            <SyllabiDataTableToolbar
              search={search}
              onSearchChange={handleSearchChange}
              statusFilter={statusFilter}
              onStatusChange={handleStatusChange}
              ayFilter={ayFilter}
              onAyFilterChange={handleAyFilterChange}
              academicYears={academicYears}
              mySyllabiOnly={mySyllabiOnly}
              onMySyllabiChange={handleMySyllabiChange}
              rowSelectionCount={Object.keys(rowSelection).length}
              onBulkDeleteClick={handleBulkDeleteClick}
              currentPath={currentPath}
              templates={templates}
              curricula={curricula}
            />
          }
        >
          <DataTable
            columns={columns}
            data={filteredData}
            emptyLabel="No syllabi found."
            pagination={pagination}
            onPaginationChange={setPagination}
            paginationLabel={(start, end, total) =>
              `Showing ${start}-${end} of ${total} syllabi`
            }
            rowSelection={rowSelection}
            onRowSelectionChange={setRowSelection}
            isRowSelectable={(row) => row.creatorId === currentUserId}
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
