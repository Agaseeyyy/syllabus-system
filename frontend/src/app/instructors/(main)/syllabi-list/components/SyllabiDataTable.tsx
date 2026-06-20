"use client";
import { useState, useMemo, useActionState } from "react";
import { RowSelectionState, type ColumnDef } from "@tanstack/react-table";
import { IconSearch, IconPlus, IconUpload } from "@tabler/icons-react";
import { Eye, Pencil, FileDown, Trash2, ArchiveIcon } from "lucide-react";
import { motion } from "motion/react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DataViewToolbar } from "@/components/data-view-toolbar";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DataTable } from "@/components/data-table";
import { DataTableCard } from "@/components/data-table-card";
import { StatusBadge, CourseCodeBadge } from "@/components/status-badge";
import { ActionMenu } from "@/components/action-menu";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { fadeSlideUp, staggerContainer, cardItem } from "@/lib/animations";
import { format } from "date-fns";
import { getOrdinalSuffix, toUiSyllabusStatus } from "@/lib/utils";
import { deleteSyllabus } from "@/actions/syllabus.action";
import { ConfirmDeleteDialog } from "@/components/confirm-delete-dialog";
import { addToRepository } from "@/actions/repository.action";
import { useActionFeedback } from "@/hooks/use-action-feedback";

export type Syllabus = {
  id: string;
  status: "PENDING" | "DRAFT" | "REVISION" | "APPROVED";
  updatedAt: string;
  academicYear: string;
  semester: string;
  yearLevel: number;
  courses: {
    courseCode: string;
    title: string;
  };
  programs: [
    {
      id: string;
      name: string;
    },
  ];
};

export function SyllabiDataTable({ data: initialData }: { data: Syllabus[] }) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | Syllabus["status"]>(
    "all",
  );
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
    () => Array.from(new Set(initialData.map((item) => item.academicYear))),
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

  function handleSearchChange(e: React.ChangeEvent<HTMLInputElement>) {
    setSearch(e.target.value);
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }

  function handleStatusChange(value: string) {
    setStatusFilter(value as "all" | Syllabus["status"]);
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }

  async function handleBulkDeleteClick() {
    const selectedIndices = Object.keys(rowSelection).map(Number);
    const selectedIds = selectedIndices.map((index) => filteredData[index].id);
    setIdsToDelete(selectedIds);
    setDeleteDialogOpen(true);
  }

  async function handleDeleteAction(formData: FormData) {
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
    successMessage: archiveState?.message,
    onSuccess: () => router.refresh(),
    onSettled: () => setArchiveDialogOpen(false),
  });

  const columns: ColumnDef<Syllabus>[] = [
    {
      id: "select",
      header: ({ table }) => (
        <div className="flex items-center justify-center">
          <Checkbox
            checked={
              table.getIsAllPageRowsSelected() ||
              (table.getIsSomePageRowsSelected() && "indeterminate")
            }
            onCheckedChange={(value) =>
              table.toggleAllPageRowsSelected(!!value)
            }
            aria-label="Select all"
          />
        </div>
      ),
      cell: ({ row }) => (
        <div className="flex items-center justify-center">
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(!!value)}
            aria-label="Select row"
          />
        </div>
      ),
      enableSorting: false,
      enableHiding: false,
    },
    {
      id: "courseCode",
      header: "COURSE CODE",
      cell: ({ row }) => (
        <CourseCodeBadge
          code={row.original.courses.courseCode}
          color="secondary"
        />
      ),
    },
    {
      id: "courseTitle",
      header: "COURSE TITLE",
      cell: ({ row }) => (
        <div className="min-w-45">
          <div className="font-semibold text-foreground leading-snug">
            {row.original.courses.title}
          </div>
          <div className="text-xs text-muted-foreground mt-0.5">
            {row.original.programs.map((p) => p.id).join(", ")} ·{" "}
            {row.original.yearLevel}
            {getOrdinalSuffix(row.original.yearLevel)} Year · AY{" "}
            {row.original.academicYear}
          </div>
        </div>
      ),
    },
    {
      id: "semester",
      header: "SEMESTER",
      cell: ({ row }) => (
        <span className="text-sm text-foreground whitespace-nowrap">
          {row.original.semester}
        </span>
      ),
    },
    {
      id: "status",
      header: "STATUS",
      cell: ({ row }) => (
        <StatusBadge status={toUiSyllabusStatus(row.original.status)} />
      ),
    },
    {
      id: "lastModified",
      header: "LAST MODIFIED",
      cell: ({ row }) => (
        <div className="whitespace-nowrap">
          <div className="text-sm text-foreground">
            {format(row.original.updatedAt, "MMM d, yyyy")}
          </div>
          <div className="text-xs text-muted-foreground mt-0.5">by System</div>
        </div>
      ),
    },
    {
      id: "actions",
      header: "ACTIONS",
      cell: ({ row }) => {
        const router = useRouter();
        return (
          <ActionMenu
            items={[
              {
                type: "item",
                label: "View Details",
                icon: Eye,
                onClick: () =>
                  router.push(`/instructors/syllabi-list/${row.original.id}`),
              },
              {
                type: "item",
                label: "Edit",
                icon: Pencil,
                onClick: () =>
                  router.push(`/instructors/syllabi-list/${row.original.id}`),
              },
              {
                type: "item",
                label: "Download PDF",
                icon: FileDown,
                onClick: () => {}, // To do
              },
              { type: "separator" },
              {
                type: "item",
                label: "Add to Repository",
                icon: ArchiveIcon,
                onClick: () => {
                  setIdsToArchive([row.original.id]);
                  setArchiveDialogOpen(true);
                },
              },
              {
                type: "item",
                label: "Delete",
                icon: Trash2,
                variant: "destructive",
                onClick: () => {
                  setIdsToDelete([row.original.id]);
                  setDeleteDialogOpen(true);
                },
              },
            ]}
          />
        );
      },
      enableSorting: false,
      enableHiding: false,
    },
  ];

  const toolbar = (
    <motion.div variants={staggerContainer} initial="hidden" animate="visible">
      <DataViewToolbar
        start={
          <>
            <motion.div
              variants={cardItem}
              className="min-w-50 max-w-xs flex-1"
            >
              <InputGroup>
                <InputGroupAddon>
                  <InputGroupText>
                    <IconSearch />
                  </InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  className="fluid-sm"
                  placeholder="Search by code or title..."
                  value={search}
                  onChange={handleSearchChange}
                />
              </InputGroup>
            </motion.div>

            <motion.div variants={cardItem}>
              <Select value={ayFilter} onValueChange={setAyFilter}>
                <SelectTrigger className="w-38.75">
                  <SelectValue placeholder="All A.Y." />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup className="text-xs">
                    <SelectItem value="all">All A.Y.</SelectItem>
                    {academicYears.map((ay) => (
                      <SelectItem key={ay} value={ay}>
                        AY {ay}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </motion.div>

            <motion.div variants={cardItem}>
              <Select value={statusFilter} onValueChange={handleStatusChange}>
                <SelectTrigger className="w-37">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="DRAFT">Draft</SelectItem>
                    <SelectItem value="PENDING">Pending Review</SelectItem>
                    <SelectItem value="APPROVED">Approved</SelectItem>
                    <SelectItem value="REVISION">Revision Needed</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </motion.div>
          </>
        }
        end={
          <div className="flex gap-2 flex-col sm:flex-row">
            {Object.keys(rowSelection).length > 0 && (
              <motion.div variants={cardItem}>
                <Button variant="destructive" onClick={handleBulkDeleteClick}>
                  <Trash2 className="w-4 h-4 mr-2" />
                  Delete Selected
                </Button>
              </motion.div>
            )}
            <motion.div variants={cardItem}>
              <Button variant="outline">
                <IconUpload data-icon="inline-start" />
                Import
              </Button>
            </motion.div>
            <motion.div variants={cardItem}>
              <Button asChild>
                <Link href={`${currentPath}/create-syllabus`}>
                  <IconPlus data-icon="inline-start" />
                  New Syllabus
                </Link>
              </Button>
            </motion.div>
          </div>
        }
      />
    </motion.div>
  );

  return (
    <>
      <motion.div
        variants={fadeSlideUp}
        initial="hidden"
        animate="visible"
        className="flex flex-col gap-4"
      >
        <DataTableCard headerContent={toolbar}>
          <DataTable
            columns={columns}
            data={filteredData}
            emptyLabel="No syllabi found."
            pagination={pagination}
            onPaginationChange={setPagination}
            paginationLabel={(start, end, total) =>
              `Showing ${start}-${end} of ${total} syllabi`
            }
            animateRows
            rowSelection={rowSelection}
            onRowSelectionChange={setRowSelection}
          />
        </DataTableCard>
      </motion.div>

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
