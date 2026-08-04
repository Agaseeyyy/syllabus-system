"use client";
import { useMemo, useState } from "react";
import { motion } from "motion/react";

import { ConfirmDeleteDialog } from "@/shared/components/feedback/confirm-delete-dialog";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { fadeSlideUp } from "@/shared/utils/animations";
import { UploadTemplateDialog } from "./upload-template-dialog";
import { TemplateDetailSheet } from "./template-detail-sheet";
import { ConfigureStructureSheet } from "./configure-structure-sheet";
import { deleteTemplate } from "@/modules/templates/actions/delete-template.action";
import { useActionState } from "react";
import { useActionFeedback } from "@/shared/hooks/use-action-feedback";
import { Template } from "@/modules/templates/types/template";
import {
  createTemplateColumns,
  type TemplateColumnMode,
} from "@/modules/templates/hooks/use-template-columns";
import { TemplateDataTableToolbar } from "./template-data-table-toolbar";

// ─── TemplateDataTable ────────────────────────────────────────────────────────

export type TemplateDataTableProps = {
  data: Template[];
  /**
   * "manage" (default): full CRUD UI — upload, configure, replace, delete.
   * "use": read-only library — hides manage actions, surfaces a "Use this template" link.
   */
  mode?: TemplateColumnMode;
  /** Href template for the "Use this template" button. Must include `{id}`. */
  useHref?: string;
};

export function TemplateDataTable({
  data: initialData,
  mode = "manage",
  useHref,
}: TemplateDataTableProps) {
  const canManage = mode === "manage";

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 15,
  });
  const [templateRefreshKey, setTemplateRefreshKey] = useState(0);

  // Action states
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(
    null,
  );
  const [detailOpen, setDetailOpen] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [templateForReplace, setTemplateForReplace] =
    useState<Template | null>(null);
  const deleteTemplateWithId = deleteTemplate.bind(
    null,
    selectedTemplate?.id ?? "",
  );
  const [deleteState, deleteAction] = useActionState(
    deleteTemplateWithId,
    undefined,
  );

  useActionFeedback({
    state: deleteState,
    successMessage: "Template deleted successfully!",
    errorMessage: "Failed to delete template!",
    onSuccess: () => {
      setDeleteOpen(false);
      setSelectedTemplate(null);
    },
  });

  const templateColumns = useMemo(
    () =>
      createTemplateColumns(
        {
          onView: (template) => {
            setSelectedTemplate(template);
            setDetailOpen(true);
          },
          onConfigure: (template) => {
            setSelectedTemplate(template);
            setConfigOpen(true);
          },
          onReplace: (template) => {
            setTemplateForReplace(template);
            setReplaceOpen(true);
          },
          onDelete: (template) => {
            setSelectedTemplate(template);
            setDeleteOpen(true);
          },
        },
        { mode, useHref },
      ),
    [mode, useHref],
  );

  const filteredData = useMemo(() => {
    let result = initialData;

    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          (item.description ?? "").toLowerCase().includes(q),
      );
    }

    if (statusFilter !== "all") {
      result = result.filter(
        (item) => item.status.toLowerCase() === statusFilter.toLowerCase(),
      );
    }

    return result;
  }, [initialData, search, statusFilter]);

  function handleSearchChange(value: string) {
    setSearch(value);
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }

  function handleStatusChange(value: string) {
    setStatusFilter(value);
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }

  return (
    <motion.div
      variants={fadeSlideUp}
      initial="hidden"
      animate="visible"
      className="flex flex-col gap-4"
    >
      <DataTableCard
        headerContent={
          <TemplateDataTableToolbar
            search={search}
            statusFilter={statusFilter}
            onSearchChange={handleSearchChange}
            onStatusChange={handleStatusChange}
            trigger={canManage ? undefined : null}
          />
        }
      >
        <DataTable
          columns={templateColumns}
          data={filteredData}
          emptyLabel="No templates found."
          pagination={pagination}
          onPaginationChange={setPagination}
          paginationLabel={(start, end, total) =>
            `Showing ${start}-${end} of ${total} templates`
          }
          animateRows
        />
      </DataTableCard>

      {selectedTemplate ? (
        <TemplateDetailSheet
          open={detailOpen}
          onOpenChange={setDetailOpen}
          refreshKey={templateRefreshKey}
          template={selectedTemplate}
          onConfigureClick={() => {
            setDetailOpen(false);
            // Small delay so drawer animation works smoothly
            setTimeout(() => setConfigOpen(true), 300);
          }}
        />
      ) : null}

      {canManage && selectedTemplate ? (
        <ConfigureStructureSheet
          open={configOpen}
          onOpenChange={(open) => {
            setConfigOpen(open);
            if (!open) {
              setSelectedTemplate(null);
            }
          }}
          refreshKey={templateRefreshKey}
          onSaved={() => setTemplateRefreshKey((value) => value + 1)}
          template={{
            name: selectedTemplate.name,
            id: selectedTemplate.id,
          }}
        />
      ) : null}

      {canManage ? (
        <UploadTemplateDialog
          existingTemplate={templateForReplace}
          open={replaceOpen}
          onOpenChange={(open) => {
            setReplaceOpen(open);
            if (!open) {
              setTemplateForReplace(null);
            }
          }}
        />
      ) : null}

      {canManage && selectedTemplate ? (
        <ConfirmDeleteDialog
          open={deleteOpen}
          onOpenChange={(open) => {
            setDeleteOpen(open);
            if (!open) {
              setSelectedTemplate(null);
            }
          }}
          title="Delete Template?"
          description={
            <>
              This will permanently delete{" "}
              <span className="font-medium text-foreground">
                {selectedTemplate.name}
              </span>
              . This action cannot be undone.
            </>
          }
          confirmText="Delete Template"
          pendingText="Deleting..."
          formAction={deleteAction}
        />
      ) : null}
    </motion.div>
  );
}
