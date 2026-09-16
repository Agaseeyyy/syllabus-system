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
  onUploadSuccess?: (template: { id: string; name: string }) => void;
  trigger?: React.ReactNode;
};

export function TemplateDataTableToolbar({
  search,
  statusFilter,
  onSearchChange,
  onStatusChange,
  onUploadSuccess,
  trigger,
}: TemplateDataTableToolbarProps) {
  return (
    <div className="w-full">
      <DataViewToolbar
        start={
          <>
            <div className="w-full sm:w-auto sm:min-w-56 sm:max-w-sm flex-1">
              <InputGroup className="w-full">
                <InputGroupAddon>
                  <InputGroupText>
                    <Search />
                  </InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  placeholder="Search templates…"
                  value={search}
                  onChange={(event) => onSearchChange(event.target.value)}
                  className="fluid-sm w-full"
                />
              </InputGroup>
            </div>

            <div className="w-full sm:w-auto">
              <Select value={statusFilter} onValueChange={onStatusChange}>
                <SelectTrigger className="w-full sm:w-42 gap-2">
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
          <div className="w-full sm:w-auto">
            {trigger === undefined ? (
              <UploadTemplateDialog onSuccess={onUploadSuccess}>
                <Button className="w-full sm:w-auto">
                  <Plus data-icon="inline-start" />
                  Upload Template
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
