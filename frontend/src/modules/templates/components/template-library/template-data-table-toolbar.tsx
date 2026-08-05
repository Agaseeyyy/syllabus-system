"use client";

import type * as React from "react";
import { Search, Plus, Filter } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { DataViewToolbar } from "@/shared/components/data-display/data-view-toolbar";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/shared/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { UploadTemplateDialog } from "./upload-template-dialog";

export type TemplateDataTableToolbarProps = {
  search: string;
  statusFilter: string;
  onSearchChange: (value: string) => void;
  onStatusChange: (value: string) => void;
  trigger?: React.ReactNode;
};

export function TemplateDataTableToolbar({
  search,
  statusFilter,
  onSearchChange,
  onStatusChange,
  trigger,
}: TemplateDataTableToolbarProps) {
  return (
    <div>
      <DataViewToolbar
        start={
          <>
            <div className="min-w-56 flex-1 max-w-sm">
              <InputGroup>
                <InputGroupAddon>
                  <InputGroupText>
                    <Search />
                  </InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  placeholder="Search templates..."
                  value={search}
                  onChange={(event) => onSearchChange(event.target.value)}
                  className="fluid-sm"
                />
              </InputGroup>
            </div>

            <div>
              <Select value={statusFilter} onValueChange={onStatusChange}>
                <SelectTrigger className="w-42 gap-2">
                  <Filter className="text-muted-foreground shrink-0" />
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
            </div>
          </>
        }
        end={
          <div>
            {trigger === undefined ? (
              <UploadTemplateDialog>
                <Button>
                  <Plus data-icon="inline-start" />
                  New Template
                </Button>
              </UploadTemplateDialog>
            ) : (
              trigger
            )}
          </div>
        }
      />
    </div>
  );
}
