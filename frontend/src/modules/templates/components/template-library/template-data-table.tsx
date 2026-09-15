"use client";
import { useCallback, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

import { ConfirmDeleteDialog } from "@/shared/components/feedback/confirm-delete-dialog";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { UploadTemplateDialog } from "./upload-template-dialog";
import { TemplateDetailSheet } from "./template-detail-sheet";
import { deleteTemplate } from "@/modules/templates/actions/delete-template.action";
import { useActionState } from "react";
import { useActionFeedback } from "@/shared/hooks/use-action-feedback";
import { Template } from "@/modules/templates/types/template";
import {
  createTemplateColumns,
  getTemplateActionItems,
  type TemplateColumnMode,
} from "@/modules/templates/hooks/use-template-columns";
import {
  ContextMenuContent,
  ContextMenuItems,
} from "@/shared/components/ui/context-menu";
import { TemplateDataTableToolbar } from "./template-data-table-toolbar";
import type { TemplateConfigurationInitial } from "@/modules/templates/data/get-template-configuration";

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
  /** Template selected via the `?template=` URL param — drives server-side config fetch. */
  selectedTemplateId?: string;
  /** Structure config fetched server-side for the selected template. */
  initialConfiguration?: TemplateConfigurationInitial | null;
};

export function TemplateDataTable({
  data: initialData,
  mode = "manage",
  useHref,
  selectedTemplateId,
  initialConfiguration,
}: TemplateDataTableProps) {
  const router = useRouter();
  const pathname = usePathname();
  const canManage = mode === "manage";

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 15,
  });

  // Action states
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(
    () => initialData.find((item) => item.id === selectedTemplateId) ?? null,
  );
  const [detailOpen, setDetailOpen] = useState(!!selectedTemplateId);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [templateForReplace, setTemplateForReplace] =
    useState<Template | null>(null);
  // Configure routes sit alongside this page under the current role area
  // (e.g. `/program-chair/template-library/<id>/configure`), so target them
  // via the current pathname rather than one role's hardcoded base.
  const configureHref = useCallback(
    (id: string) => `${pathname}/${id}/configure`,
    [pathname],
  );
  const deleteTemplateWithId = deleteTemplate.bind(
    null,
    selectedTemplate?.id ?? "",
  );
  const [deleteState, deleteAction] = useActionState(
    deleteTemplateWithId,
    undefined,
  );
  const selectTemplate = useCallback(
    (template: Template) => {
      setSelectedTemplate(template);
      router.replace(`${pathname}?template=${template.id}`, { scroll: false });
    },
    [router, pathname],
  );

  useActionFeedback({
    state: deleteState,
    successMessage: "Deleted template.",
    errorMessage: "Could not delete template. Try again.",
    onSuccess: () => {
      setDeleteOpen(false);
      setSelectedTemplate(null);
      if (selectedTemplateId) {
        router.replace(pathname, { scroll: false });
      }
    },
  });

  const templateHandlers = useMemo(
    () => ({
      onView: (template: Template) => {
        selectTemplate(template);
        setDetailOpen(true);
      },
      onConfigure: (template: Template) => {
        setDetailOpen(false);
        router.push(configureHref(template.id));
      },
      onReplace: (template: Template) => {
        setDetailOpen(false);
        setTemplateForReplace(template);
        setReplaceOpen(true);
      },
      onDelete: (template: Template) => {
        setDetailOpen(false);
        setSelectedTemplate(template);
        setDeleteOpen(true);
      },
    }),
    [selectTemplate, router, configureHref],
  );

  const templateColumns = useMemo(
    () => createTemplateColumns(templateHandlers, { mode, useHref }),
    [templateHandlers, mode, useHref],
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

  const handleUploadSuccess = useCallback(
    (uploadedTemplate: { id: string; name: string }) => {
      router.push(configureHref(uploadedTemplate.id));
    },
    [router, configureHref],
  );

  return (
    <div className="flex flex-col gap-4">
      <DataTableCard
        headerContent={
          <TemplateDataTableToolbar
            search={search}
            statusFilter={statusFilter}
            onSearchChange={handleSearchChange}
            onStatusChange={handleStatusChange}
            onUploadSuccess={handleUploadSuccess}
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
          onRowClick={(row) => {
            if (mode === "use" && useHref) {
              router.push(useHref.replace("{id}", row.original.id));
            } else {
              selectTemplate(row.original);
              setDetailOpen(true);
            }
          }}
          renderRowContextMenu={(row) => (
            <ContextMenuContent className="w-48">
              <ContextMenuItems
                items={getTemplateActionItems(row.original, templateHandlers, {
                  mode,
                  useHref,
                })}
              />
            </ContextMenuContent>
          )}
        />
      </DataTableCard>

      {selectedTemplate ? (
        <TemplateDetailSheet
          open={detailOpen}
          onOpenChange={(open) => {
            setDetailOpen(open);
            if (!open) {
              setSelectedTemplate(null);
              if (selectedTemplateId) {
                router.replace(pathname, { scroll: false });
              }
            }
          }}
          template={selectedTemplate}
          onConfigureClick={() => {
            setDetailOpen(false);
            setSelectedTemplate(null);
            router.push(configureHref(selectedTemplate.id));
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
          onSuccess={handleUploadSuccess}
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
          title="Delete template?"
          description={
            <>
              Delete{" "}
              <span className="font-medium text-foreground">
                {selectedTemplate.name}
              </span>
              ? This action cannot be undone.
            </>
          }
          confirmText="Delete Template"
          pendingText="Deleting…"
          formAction={deleteAction}
        />
      ) : null}
    </div>
  );
}
