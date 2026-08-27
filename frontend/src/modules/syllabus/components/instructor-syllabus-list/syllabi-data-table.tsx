"use client";

import { useMemo, useState, useActionState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { RowSelectionState } from "@tanstack/react-table";
import { ArchiveIcon, Eye, Pencil, Share2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { ConfirmDeleteDialog } from "@/shared/components/feedback/confirm-delete-dialog";
import { useActionFeedback } from "@/shared/hooks/use-action-feedback";
import { deleteSyllabus } from "@/modules/syllabus/actions/delete-syllabus.action";
import { addToRepository } from "@/modules/syllabus/actions/add-to-repository.action";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/shared/components/ui/context-menu";
import { toUiSyllabusStatus } from "@/shared/utils/utils";

import { SyllabiDataTableToolbar } from "./syllabi-data-table-toolbar";
import { useSyllabiColumns } from "@/modules/syllabus/hooks/use-syllabi-columns";
import type {
  InstructorSyllabus,
  InstructorSyllabusStatus,
} from "@/modules/syllabus/types/instructor-syllabus";

export function SyllabiDataTable({
  data: initialData,
}: {
  data: InstructorSyllabus[];
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | InstructorSyllabusStatus
  >("all");
  const [ayFilter, setAyFilter] = useState("all");
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 8,
  });
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [idsToDelete, setIdsToDelete] = useState<string[]>([]);
  const [archiveDialogOpen, setArchiveDialogOpen] = useState(false);
  const [idsToArchive, setIdsToArchive] = useState<string[]>([]);
  const currentPath = usePathname();
  const router = useRouter();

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

  const filteredData = useMemo(() => {
    let result = initialData;

    if (search.trim()) {
      const q = search.toLowerCase();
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
  }, [initialData, search, statusFilter, ayFilter]);

  function handleSearchChange(value: string) {
    setSearch(value);
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }

  function handleStatusChange(value: string) {
    setStatusFilter(value as "all" | InstructorSyllabusStatus);
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }

  function handleAyFilterChange(value: string) {
    setAyFilter(value);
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

  function handleBulkDeleteClick() {
    const selectedIndices = Object.keys(rowSelection).map(Number);
    const selectedIds = selectedIndices.map((index) => filteredData[index].id);
    setIdsToDelete(selectedIds);
    setDeleteDialogOpen(true);
  }

  async function handleDeleteAction(_formData: FormData) {
    await deleteSyllabus(idsToDelete);
    setRowSelection({});
    setDeleteDialogOpen(false);
    router.refresh();
  }

  const [archiveState, archiveAction, archivePending] = useActionState(
    addToRepository,
    undefined,
  );

  useActionFeedback({
    state: archiveState,
    successMessage: "Syllabus added to repository.",
    onSuccess: () => router.refresh(),
    onSettled: () => setArchiveDialogOpen(false),
  });

  const columns = useSyllabiColumns({
    onDeleteClick: handleDeleteClick,
    onArchiveClick: handleArchiveClick,
  });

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
              rowSelectionCount={Object.keys(rowSelection).length}
              onBulkDeleteClick={handleBulkDeleteClick}
              currentPath={currentPath}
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
            onRowClick={(row) => {
              router.push(`/instructors/syllabi-list/${row.original.id}`);
            }}
            renderRowContextMenu={(row) => {
              const item = row.original;
              const uiStatus = toUiSyllabusStatus(item.status);
              const editable = uiStatus === "Draft" || uiStatus === "Revision Needed";
              const primaryLabel =
                uiStatus === "Draft"
                  ? "Edit"
                  : uiStatus === "Revision Needed"
                    ? "Revise"
                    : "View";
              const PrimaryIcon = editable ? Pencil : Eye;

              return (
                <ContextMenuContent className="w-48">
                  <ContextMenuItem
                    onClick={() =>
                      router.push(`/instructors/syllabi-list/${item.id}`)
                    }
                  >
                    <PrimaryIcon className="size-3.5" />
                    <span>{primaryLabel}</span>
                  </ContextMenuItem>
                  {item.status === "APPROVED" && (
                    <ContextMenuItem
                      onClick={async () => {
                        try {
                          const res = await fetch(
                            `/api/v1/syllabus/${item.id}/public-share`,
                            {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ isPublic: true }),
                            },
                          );
                          if (res.ok) {
                            const data = await res.json();
                            const token = data.resources?.publicShareToken;
                            if (token) {
                              const url = `${window.location.origin}/public/syllabus/${token}`;
                              await navigator.clipboard.writeText(url);
                              toast.success("Public share link copied to clipboard!");
                            }
                          }
                        } catch {
                          toast.error("Failed to copy public link");
                        }
                      }}
                    >
                      <Share2 className="size-3.5" />
                      <span>Copy Public Link</span>
                    </ContextMenuItem>
                  )}
                  <ContextMenuItem onClick={() => handleArchiveClick(item.id)}>
                    <ArchiveIcon className="size-3.5" />
                    <span>Add to Repository</span>
                  </ContextMenuItem>
                  <ContextMenuSeparator />
                  <ContextMenuItem
                    variant="destructive"
                    onClick={() => handleDeleteClick(item.id)}
                  >
                    <Trash2 className="size-3.5" />
                    <span>Delete</span>
                  </ContextMenuItem>
                </ContextMenuContent>
              );
            }}
          />
        </DataTableCard>
      </div>

      <ConfirmDeleteDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        title={
          idsToDelete.length > 1
            ? "Delete Multiple Syllabi?"
            : "Delete Syllabus?"
        }
        description={`Are you sure you want to delete ${
          idsToDelete.length > 1
            ? `these ${idsToDelete.length} syllabi`
            : "this syllabus"
        }? This action cannot be undone.`}
        formAction={handleDeleteAction}
      />

      <ConfirmDeleteDialog
        open={archiveDialogOpen}
        onOpenChange={setArchiveDialogOpen}
        title="Add to Syllabus Repository"
        description="This will archive the selected syllabus into the repository. Are you sure you want to proceed?"
        confirmText="Archive"
        pendingText="Archiving..."
        formAction={archiveAction}
        icon={<ArchiveIcon className="size-5" />}
        variant="default"
        className="bg-primary/10 text-primary"
      >
        {idsToArchive.map((id) => (
          <input key={id} type="hidden" name="ids" value={id} />
        ))}
      </ConfirmDeleteDialog>
    </>
  );
}
