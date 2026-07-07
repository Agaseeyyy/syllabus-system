"use client";

import { useActionState, useCallback, useMemo, useState } from "react";
import { motion } from "motion/react";

import {
  deleteCourseByIdAction,
  type DeleteCourseState,
} from "@/modules/courses/actions/courses.action";
import type { InstructorCourse, ProgramOption } from "@/modules/courses/types";
import { CourseFormDialog } from "@/modules/courses/components/course-form-dialog";
import { CoursesDataTableToolbar } from "@/modules/courses/components/courses-data-table-toolbar";
import { createCourseColumns } from "@/modules/courses/lib/hooks/use-course-columns";
import { ConfirmDeleteDialog } from "@/shared/components/feedback/confirm-delete-dialog";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { useActionFeedback } from "@/shared/hooks/use-action-feedback";
import { fadeSlideUp } from "@/shared/lib/animations";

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

  const handleSearchChange = useCallback((value: string) => {
    setSearch(value);
    setPagination((p) => ({ ...p, pageIndex: 0 }));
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

  const columns = useMemo(
    () => createCourseColumns({ onEdit: openEdit, onDelete: openDelete }),
    [openEdit, openDelete],
  );

  return (
    <motion.div
      variants={fadeSlideUp}
      initial="hidden"
      animate="visible"
      className="flex flex-col gap-4"
    >
      <DataTableCard
        headerContent={
          <CoursesDataTableToolbar
            search={search}
            onSearchChange={handleSearchChange}
            onCreate={openCreate}
          />
        }
      >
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
