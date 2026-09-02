"use client";
import { useCallback, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

import { ConfirmDeleteDialog } from "@/shared/components/feedback/confirm-delete-dialog";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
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
import { FileText, Eye, Sliders, Upload, Trash2 } from "lucide-react";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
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
  const selectTemplate = useCallback(
    (template: Template) => {
      setSelectedTemplate(template);
      router.replace(`${pathname}?template=${template.id}`, { scroll: false });
    },
    [router, pathname],
  );

  useActionFeedback({
    state: deleteState,
    successMessage: "Template deleted successfully!",
    errorMessage: "Failed to delete template!",
    onSuccess: () => {
      setDeleteOpen(false);
      setSelectedTemplate(null);
      if (selectedTemplateId) {
        router.replace(pathname, { scroll: false });
      }
    },
  });

  const templateColumns = useMemo(
    () =>
      createTemplateColumns(
        {
          onView: (template) => {
            selectTemplate(template);
            setDetailOpen(true);
          },
          onConfigure: (template) => {
            setDetailOpen(false);
            router.push(`/dean-staff/template-library/${template.id}/configure`);
          },
          onReplace: (template) => {
            setDetailOpen(false);
            setTemplateForReplace(template);
            setReplaceOpen(true);
          },
          onDelete: (template) => {
            setDetailOpen(false);
            setSelectedTemplate(template);
            setDeleteOpen(true);
          },
        },
        { mode, useHref },
      ),
    [mode, useHref, selectTemplate, router],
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
      setSelectedTemplate({
        id: uploadedTemplate.id,
        name: uploadedTemplate.name,
        description: null,
        status: "active",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as Template);
      setConfigOpen(true);
      router.refresh();
    },
    [router],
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
          renderRowContextMenu={(row) => {
            if (mode === "use") {
              return (
                <ContextMenuContent className="w-44">
                  <ContextMenuItem
                    onClick={() => {
                      if (useHref) {
                        router.push(useHref.replace("{id}", row.original.id));
                      }
                    }}
                  >
                    <FileText className="size-3.5" />
                    <span>Use Template</span>
                  </ContextMenuItem>
                </ContextMenuContent>
              );
            }
            return (
              <ContextMenuContent className="w-44">
                <ContextMenuItem
                  onClick={() => {
                    selectTemplate(row.original);
                    setDetailOpen(true);
                  }}
                >
                  <Eye className="size-3.5" />
                  <span>View Details</span>
                </ContextMenuItem>
                <ContextMenuItem
                  onClick={() => {
                    router.push(
                      `/dean-staff/template-library/${row.original.id}/configure`,
                    );
                  }}
                >
                  <Sliders className="size-3.5" />
                  <span>Configure</span>
                </ContextMenuItem>
                <ContextMenuItem
                  onClick={() => {
                    setTemplateForReplace(row.original);
                    setReplaceOpen(true);
                  }}
                >
                  <Upload className="size-3.5" />
                  <span>Replace</span>
                </ContextMenuItem>
                <ContextMenuSeparator />
                <ContextMenuItem
                  variant="destructive"
                  onClick={() => {
                    setSelectedTemplate(row.original);
                    setDeleteOpen(true);
                  }}
                >
                  <Trash2 className="size-3.5" />
                  <span>Delete</span>
                </ContextMenuItem>
              </ContextMenuContent>
            );
          }}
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
            router.push(
              `/dean-staff/template-library/${selectedTemplate.id}/configure`,
            );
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
              if (selectedTemplateId) {
                router.replace(pathname, { scroll: false });
              }
            }
          }}
          onSaved={() => router.refresh()}
          template={{
            name: selectedTemplate.name,
            id: selectedTemplate.id,
            updatedAt: selectedTemplate.updatedAt,
          }}
          initialConfiguration={
            selectedTemplate.id === selectedTemplateId
              ? initialConfiguration
              : null
          }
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
    </div>
  );
}
