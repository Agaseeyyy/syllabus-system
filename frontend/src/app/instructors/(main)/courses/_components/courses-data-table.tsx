"use client";

import { useActionState, useCallback, useMemo, useState } from "react";
import { type ColumnDef } from "@tanstack/react-table";
import { IconPlus, IconSearch } from "@tabler/icons-react";
import { Pencil, Trash2 } from "lucide-react";
import { motion } from "motion/react";

import {
  deleteCourseByIdAction,
  type DeleteCourseState,
} from "@/actions/courses.action";
import type { InstructorCourse, ProgramOption } from "../types";
import { CourseFormDialog } from "./course-form-dialog";
import { ActionMenu } from "@/components/action-menu";
import { ConfirmDeleteDialog } from "@/components/confirm-delete-dialog";
import { DataTable } from "@/components/data-table";
import { DataTableCard } from "@/components/data-table-card";
import { DataViewToolbar } from "@/components/data-view-toolbar";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { CourseCodeBadge } from "@/components/status-badge";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { cardItem, fadeSlideUp, staggerContainer } from "@/lib/animations";
import { toHeaderCase } from "js-convert-case";
import { formatClassSummary, formatProgramIds } from "@/utils/courses.utils";

type CoursesDataTableProps = {
  data: InstructorCourse[];
  programs: ProgramOption[];
};

export function CoursesDataTable({
  data: initialData,
  programs,
}: CoursesDataTableProps) {
  const [search, setSearch] = useState("");
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 8,
  });

  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [formCourse, setFormCourse] = useState<InstructorCourse | undefined>();
  const [courseDialogKey, setCourseDialogKey] = useState(0);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<InstructorCourse | null>(
    null,
  );

  const [deleteState, deleteAction] = useActionState(
    deleteCourseByIdAction.bind(null, deleteTarget?.id ?? ""),
    undefined as DeleteCourseState,
  );

  useActionFeedback({
    state: deleteState,
    successMessage: "Course deleted.",
    errorMessage: "Could not delete course.",
    onSuccess: () => {
      setDeleteOpen(false);
      setDeleteTarget(null);
    },
  });

  const openCreate = useCallback(() => {
    setFormMode("create");
    setFormCourse(undefined);
    setCourseDialogKey((k) => k + 1);
    setFormOpen(true);
  }, []);

  const openEdit = useCallback((course: InstructorCourse) => {
    setFormMode("edit");
    setFormCourse(course);
    setCourseDialogKey((k) => k + 1);
    setFormOpen(true);
  }, []);

  const openDelete = useCallback((course: InstructorCourse) => {
    setDeleteTarget(course);
    setDeleteOpen(true);
  }, []);

  const filteredData = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return initialData;
    return initialData.filter(
      (row) =>
        row.courseCode.toLowerCase().includes(q) ||
        row.title.toLowerCase().includes(q) ||
        (row.prerequisites?.toLowerCase().includes(q) ?? false) ||
        row.programs.some(
          (p) =>
            p.id.toLowerCase().includes(q) || p.name.toLowerCase().includes(q),
        ),
    );
  }, [initialData, search]);

  const columns = useMemo<ColumnDef<InstructorCourse>[]>(
    () => [
      {
        id: "courseCode",
        header: "CODE",
        cell: ({ row }) => (
          <CourseCodeBadge code={row.original.courseCode} color="secondary" />
        ),
      },
      {
        id: "title",
        header: "COURSE",
        cell: ({ row }) => (
          <div className="flex min-w-56 max-w-md flex-col gap-0.5">
            <span className="font-semibold leading-snug text-foreground">
              {row.original.title}
            </span>
            <span className="font-mono text-xs text-muted-foreground">
              {formatProgramIds(row.original.programs)}
            </span>
          </div>
        ),
      },
      {
        id: "units",
        header: "UNITS",
        cell: ({ row }) => (
          <span className="tabular-nums text-foreground">
            {row.original.units}
          </span>
        ),
      },
      {
        id: "prerequisites",
        header: "PREREQUISITES",
        cell: ({ row }) => {
          const p = row.original.prerequisites?.trim();
          if (!p) {
            return (
              <span className="text-muted-foreground text-sm">—</span>
            );
          }
          return (
            <p
              className="max-w-xs text-sm leading-snug text-muted-foreground line-clamp-2"
              title={p}
            >
              {p}
            </p>
          );
        },
      },
      {
        id: "hours",
        header: "HOURS",
        cell: ({ row }) => (
          <span className="text-muted-foreground text-sm">
            {formatClassSummary(row.original.classes)}
          </span>
        ),
      },
      {
        id: "actions",
        header: () => <div className="text-right">ACTIONS</div>,
        cell: ({ row }) => (
          <div className="flex justify-end">
            <ActionMenu
              items={[
                {
                  type: "item",
                  label: "Edit",
                  icon: Pencil,
                  onClick: () => openEdit(row.original),
                },
                { type: "separator" },
                {
                  type: "item",
                  label: "Delete",
                  icon: Trash2,
                  variant: "destructive",
                  onClick: () => openDelete(row.original),
                },
              ]}
            />
          </div>
        ),
      },
    ],
    [openEdit, openDelete],
  );

  const toolbar = (
    <motion.div variants={staggerContainer} initial="hidden" animate="visible">
      <DataViewToolbar
        start={
          <>
            <motion.div
              variants={cardItem}
              className="min-w-56 max-w-sm flex-1"
            >
              <InputGroup>
                <InputGroupAddon>
                  <InputGroupText>
                    <IconSearch />
                  </InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  placeholder="Search by code, title, prerequisites, or program ID…"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPagination((p) => ({ ...p, pageIndex: 0 }));
                  }}
                  className="fluid-sm"
                />
              </InputGroup>
            </motion.div>
          </>
        }
        end={
          <motion.div variants={cardItem}>
            <Button type="button" onClick={openCreate}>
              <IconPlus data-icon="inline-start" />
              Add course
            </Button>
          </motion.div>
        }
      />
    </motion.div>
  );

  return (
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
          emptyLabel={
            initialData.length === 0
              ? "No courses yet. Use Add course to create one."
              : "No courses match your search."
          }
          pagination={pagination}
          onPaginationChange={setPagination}
          paginationLabel={(start, end, total) =>
            `Showing ${start}-${end} of ${total} courses`
          }
          animateRows
        />
      </DataTableCard>

      <CourseFormDialog
        key={courseDialogKey}
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setFormCourse(undefined);
        }}
        mode={formMode}
        programs={programs}
        course={formCourse}
        courseOptions={initialData}
      />

      {deleteTarget ? (
        <ConfirmDeleteDialog
          open={deleteOpen}
          onOpenChange={(open) => {
            setDeleteOpen(open);
            if (!open) setDeleteTarget(null);
          }}
          title="Delete course?"
          description={
            <>
              This will remove{" "}
              <span className="font-medium text-foreground">
                {deleteTarget.courseCode}
              </span>{" "}
              ({deleteTarget.title}) from your courses. Syllabi that use it may
              be affected.
            </>
          }
          confirmText="Delete"
          pendingText="Deleting…"
          formAction={deleteAction}
        />
      ) : null}
    </motion.div>
  );
}
