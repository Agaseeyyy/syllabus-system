'use client';
import { useMemo, useState } from 'react';
import { type ColumnDef } from '@tanstack/react-table';
import {
  IconSearch,
  IconPlus,
  IconFilter,
  IconLayoutGrid,
} from '@tabler/icons-react';
import { Eye, Copy, Download, Trash2, Settings2, Lock } from 'lucide-react';
import { motion } from 'motion/react';

import { Button } from '@/components/ui/button';
import { ConfirmDeleteDialog } from '@/components/confirm-delete-dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { DataTable } from '@/components/data-table';
import { StatusBadge } from '@/components/status-badge';
import { ActionMenu } from '@/components/action-menu';
import type { StatusVariant } from '@/components/status-badge';
import { fadeSlideUp, staggerContainer, cardItem } from '@/lib/animations';
import { format } from 'date-fns';

// New components
import { UploadTemplateDialog } from './UploadTemplateDialog';
import { TemplateDetailSheet } from './TemplateDetailSheet';
import { LockedFieldsDrawer } from './LockedFieldsDrawer';
import { ConfigureStructureSheet } from './ConfigureStructureSheet';
import { deleteTemplate } from '../action';
import { useActionState } from 'react';
import { useActionFeedback } from '@/hooks/use-action-feedback';

// ─── Types ───────────────────────────────────────────────────────────────────
type Template = {
  id: string;
  name: string;
  description: string | null;
  status: string;
  path: string;
  createdAt: string;
  updatedAt: string;
  modifiedBy: string;
};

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
  if (s === 'active') return 'Active';
  if (s === 'draft') return 'Draft';
  if (s === 'archived') return 'Revision Needed';
  return 'Pending Review';
}

// ─── TemplateDataTable ────────────────────────────────────────────────────────

export function TemplateDataTable({ data: initialData }: { data: Template[] }) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 4,
  });

  // Action states
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(
    null
  );
  const [detailOpen, setDetailOpen] = useState(false);
  const [lockedFieldsOpen, setLockedFieldsOpen] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const deleteTemplateWithId = deleteTemplate.bind(
    null,
    selectedTemplate?.id ?? ''
  );
  const [deleteState, deleteAction] = useActionState(
    deleteTemplateWithId,
    undefined
  );

  useActionFeedback({
    state: deleteState,
    successMessage: 'Template deleted successfully!',
    errorMessage: 'Failed to delete template!',
    onSuccess: () => {
      setDeleteOpen(false);
      setSelectedTemplate(null);
    },
  });

  // We define columns inside useMemo to access the state handlers
  const templateColumns = useMemo<ColumnDef<Template>[]>(
    () => [
      {
        id: 'templateName',
        accessorKey: 'name',
        header: 'TEMPLATE NAME',
        cell: ({ row }) => (
          <div className="flex items-center gap-3 min-w-56">
            <TemplateIcon />
            <div className="flex flex-col">
              <span className="font-semibold text-foreground leading-snug">
                {row.original.name}
              </span>
              <span className="text-xs text-muted-foreground mt-0.5">
                {row.original.description || 'No description provided'}
              </span>
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'updatedAt',
        header: 'LAST MODIFIED',
        cell: ({ row }) => (
          <div className="whitespace-nowrap">
            <div className="text-sm text-foreground">
              {format(new Date(row.original.updatedAt), 'MMM d, yyyy')}
            </div>
            <div className="text-xs text-muted-foreground mt-0.5">
              by {row.original.modifiedBy || 'Unknown'}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'status',
        header: 'STATUS',
        cell: ({ row }) => (
          <StatusBadge
            status={toStatusVariant(row.original.status)}
            shape="pill"
          />
        ),
      },
      {
        id: 'actions',
        header: 'ACTIONS',
        cell: ({ row }) => (
          <ActionMenu
            items={[
              {
                type: 'item',
                label: 'View Template',
                icon: Eye,
                onClick: () => {
                  setSelectedTemplate(row.original);
                  setDetailOpen(true);
                },
              },
              {
                type: 'item',
                label: 'Configure Structure',
                icon: Settings2,
                onClick: () => {
                  setSelectedTemplate(row.original);
                  setConfigOpen(true);
                },
              },
              {
                type: 'item',
                label: 'Edit Locked Fields',
                icon: Lock,
                onClick: () => {
                  setSelectedTemplate(row.original);
                  setLockedFieldsOpen(true);
                },
              },
              { type: 'separator' },
              { type: 'item', label: 'Duplicate', icon: Copy },
              { type: 'item', label: 'Export', icon: Download },
              { type: 'separator' },
              {
                type: 'item',
                label: 'Delete',
                icon: Trash2,
                variant: 'destructive',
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
    []
  );

  const filteredData = useMemo(() => {
    let result = initialData;

    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          (item.description ?? '').toLowerCase().includes(q)
      );
    }

    if (statusFilter !== 'all') {
      result = result.filter(
        (item) => item.status.toLowerCase() === statusFilter.toLowerCase()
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
    <motion.div
      className="flex flex-wrap items-center gap-3"
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
    >
      <motion.div
        variants={cardItem}
        className="relative flex-1 min-w-56 max-w-sm"
      >
        <IconSearch className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
        <Input
          placeholder="Search templates..."
          className="pl-9"
          value={search}
          onChange={handleSearchChange}
        />
      </motion.div>

      <motion.div variants={cardItem}>
        <Select value={statusFilter} onValueChange={handleStatusChange}>
          <SelectTrigger className="w-42 gap-2">
            <IconFilter className="size-4 text-muted-foreground shrink-0" />
            <SelectValue placeholder="All Statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="archived">Archived</SelectItem>
          </SelectContent>
        </Select>
      </motion.div>

      <motion.div
        variants={cardItem}
        className="ml-auto flex items-center gap-2"
      >
        <UploadTemplateDialog>
          <Button size="sm">
            <IconPlus className="size-4 mr-1" />
            New Template
          </Button>
        </UploadTemplateDialog>
      </motion.div>
    </motion.div>
  );

  return (
    <motion.div variants={fadeSlideUp} initial="hidden" animate="visible">
      <DataTable
        columns={templateColumns}
        data={filteredData}
        toolbar={toolbar}
        emptyLabel="No templates found."
        pagination={pagination}
        onPaginationChange={setPagination}
        paginationLabel={(start, end, total) =>
          `Showing ${start}-${end} of ${total} templates`
        }
        animateRows
      />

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

      {selectedTemplate ? (
        <LockedFieldsDrawer
          open={lockedFieldsOpen}
          onOpenChange={(open) => {
            setLockedFieldsOpen(open);
            if (!open) {
              setSelectedTemplate(null);
            }
          }}
          template={{ name: selectedTemplate.name, id: selectedTemplate.id }}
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
              This will permanently delete{' '}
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
