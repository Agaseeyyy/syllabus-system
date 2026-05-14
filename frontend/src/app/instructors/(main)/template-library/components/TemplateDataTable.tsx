"use client";
import { useMemo, useState } from "react";
import { type ColumnDef } from "@tanstack/react-table";
import {
  IconSearch,
  IconPlus,
  IconFilter,
  IconLayoutGrid,
} from "@tabler/icons-react";
import {
  Eye,
  Copy,
  Download,
  Trash2,
  Settings2,
  Upload,
} from "lucide-react";
import { motion } from "motion/react";

import { Button } from "@/components/ui/button";
import { ConfirmDeleteDialog } from "@/components/confirm-delete-dialog";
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
import { StatusBadge } from "@/components/status-badge";
import { ActionMenu } from "@/components/action-menu";
import type { StatusVariant } from "@/components/status-badge";
import { fadeSlideUp, staggerContainer, cardItem } from "@/lib/animations";
import { format } from "date-fns";

// New components
import { UploadTemplateDialog } from "./UploadTemplateDialog";
import { TemplateDetailSheet } from "./TemplateDetailSheet";
import { ConfigureStructureSheet } from "./ConfigureStructureSheet";
import { deleteTemplate } from "../action";
import { useActionState } from "react";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { Template } from "../type";

// ─── Sub-components ───────────────────────────────────────────────────────────

function TemplateIcon() {
  return (
    <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 border border-primary/20 text-primary">
      <IconLayoutGrid className="size-5" />
    </div>
  );
}

function toStatusVariant(status: string): StatusVariant {
  const s = status.toLowerCase();
  if (s === "active") return "Active";
  if (s === "draft") return "Draft";
  if (s === "archived") return "Revision Needed";
  return "Pending Review";
}

// ─── TemplateDataTable ────────────────────────────────────────────────────────

export function TemplateDataTable({ data: initialData }: { data: Template[] }) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 4,
  });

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

  // We define columns inside useMemo to access the state handlers
  const templateColumns = useMemo<ColumnDef<Template>[]>(
    () => [
      {
        id: "templateName",
        accessorKey: "name",
        header: "TEMPLATE NAME",
        cell: ({ row }) => (
          <div className="flex items-center gap-3 min-w-56">
            <TemplateIcon />
            <div className="flex flex-col">
              <span className="font-semibold text-foreground leading-snug">
                {row.original.name}
              </span>
              <span className="text-xs text-muted-foreground mt-0.5">
                {row.original.description || "No description provided"}
              </span>
            </div>
          </div>
        ),
      },
      {
        accessorKey: "updatedAt",
        header: "LAST MODIFIED",
        cell: ({ row }) => (
          <div className="whitespace-nowrap">
            <div className="text-sm text-foreground">
              {format(new Date(row.original.updatedAt), "MMM d, yyyy")}
            </div>
            <div className="text-xs text-muted-foreground mt-0.5">
              by {row.original.modifiedBy || "Unknown"}
            </div>
          </div>
        ),
      },
      {
        accessorKey: "status",
        header: "STATUS",
        cell: ({ row }) => (
          <StatusBadge
            status={toStatusVariant(row.original.status)}
            shape="pill"
          />
        ),
      },
      {
        id: "actions",
        header: "ACTIONS",
        cell: ({ row }) => (
          <ActionMenu
            items={[
              {
                type: "item",
                label: "View Template",
                icon: Eye,
                onClick: () => {
                  setSelectedTemplate(row.original);
                  setDetailOpen(true);
                },
              },
              {
                type: "item",
                label: "Configure Structure",
                icon: Settings2,
                onClick: () => {
                  setSelectedTemplate(row.original);
                  setConfigOpen(true);
                },
              },
              {
                type: "item",
                label: "Replace file",
                icon: Upload,
                onClick: () => {
                  setTemplateForReplace(row.original);
                  setReplaceOpen(true);
                },
              },
              { type: "separator" },
              {
                type: "item",
                label: "Duplicate",
                icon: Copy,
                disabled: true,
                title: "Currently not available yet",
              },
              { type: "item", label: "Export", icon: Download },
              { type: "separator" },
              {
                type: "item",
                label: "Delete",
                icon: Trash2,
                variant: "destructive",
                onClick: () => {
                  setSelectedTemplate(row.original);
                  setDeleteOpen(true);
                },
              },
            ]}
          />
        ),
        enableSorting: false,
        enableHiding: false,
      },
    ],
    [],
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

  function handleSearchChange(e: React.ChangeEvent<HTMLInputElement>) {
    setSearch(e.target.value);
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }

  function handleStatusChange(value: string) {
    setStatusFilter(value);
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }

  const toolbar = (
    <motion.div variants={staggerContainer} initial="hidden" animate="visible">
      <DataViewToolbar
        start={
          <>
            <motion.div
              variants={cardItem}
              className="min-w-56 flex-1 max-w-sm"
            >
              <InputGroup>
                <InputGroupAddon>
                  <InputGroupText>
                    <IconSearch />
                  </InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  placeholder="Search templates..."
                  value={search}
                  onChange={handleSearchChange}
                  className="fluid-sm"
                />
              </InputGroup>
            </motion.div>

            <motion.div variants={cardItem}>
              <Select value={statusFilter} onValueChange={handleStatusChange}>
                <SelectTrigger className="w-42 gap-2">
                  <IconFilter className="text-muted-foreground shrink-0" />
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="draft">Draft</SelectItem>
                    <SelectItem value="archived">Archived</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </motion.div>
          </>
        }
        end={
          <motion.div variants={cardItem}>
            <UploadTemplateDialog>
              <Button>
                <IconPlus data-icon="inline-start" />
                New Template
              </Button>
            </UploadTemplateDialog>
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
          template={selectedTemplate}
          onConfigureClick={() => {
            setDetailOpen(false);
            // Small delay so drawer animation works smoothly
            setTimeout(() => setConfigOpen(true), 300);
          }}
        />
      ) : null}

      {selectedTemplate ? (
        <ConfigureStructureSheet
          open={configOpen}
          onOpenChange={(open) => {
            setConfigOpen(open);
            if (!open) {
              setSelectedTemplate(null);
            }
          }}
          template={{
            name: selectedTemplate.name,
            id: selectedTemplate.id,
          }}
        />
      ) : null}

      {templateForReplace ? (
        <UploadTemplateDialog
          existingTemplate={{
            id: templateForReplace.id,
            name: templateForReplace.name,
            description: templateForReplace.description,
          }}
          open={replaceOpen}
          onOpenChange={(open) => {
            setReplaceOpen(open);
            if (!open) setTemplateForReplace(null);
          }}
        />
      ) : null}

      {selectedTemplate ? (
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
