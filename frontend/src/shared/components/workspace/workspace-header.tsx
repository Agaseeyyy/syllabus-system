"use client";

import React from "react";
import Link from "next/link";
import { PanelLeftClose, PanelLeftOpen, Eye, EyeOff, Save, Send } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { SidebarTrigger } from "@/shared/components/ui/sidebar";
import { Spinner } from "@/shared/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { WorkspaceHeaderAiToggle } from "./workspace-header-ai-toggle";

export interface WorkspaceHeaderProps {
  isSidebarOpen?: boolean;
  onToggleSidebar?: () => void;
  entityType?: string;
  entityCode?: string;
  breadcrumbHref: string;
  breadcrumbLabel: string;
  title: string;
  status?: string;
  metadata?: React.ReactNode;
  isPreviewOpen?: boolean;
  onTogglePreview?: () => void;
  isAiOpen?: boolean;
  onToggleAi?: () => void;
  isAiGenerating?: boolean;
  pendingAiCount?: number;
  downloadMenu?: React.ReactNode;
  saveState?: {
    isSaving?: boolean;
    hasChanges?: boolean;
    onSave?: () => void;
  };
  submitAction?: {
    isSubmitting?: boolean;
    onSubmit?: () => void;
    label?: string;
    disabled?: boolean;
    disabledReason?: string;
  };
  extraActions?: React.ReactNode;
  readOnly?: boolean;
}

export function WorkspaceHeader({
  isSidebarOpen,
  onToggleSidebar,
  entityType = "SYLLABUS",
  entityCode,
  breadcrumbHref,
  breadcrumbLabel,
  title,
  status,
  metadata,
  isPreviewOpen,
  onTogglePreview,
  isAiOpen,
  onToggleAi,
  isAiGenerating = false,
  pendingAiCount = 0,
  downloadMenu,
  saveState,
  submitAction,
  extraActions,
  readOnly = false,
}: WorkspaceHeaderProps) {
  const getStatusBadgeStyle = (
    st?: string,
  ): {
    variant?: "muted";
    tint?: "chart-1" | "chart-2" | "chart-3" | "destructive";
  } => {
    switch (st?.toUpperCase()) {
      case "ACTIVE":
      case "APPROVED":
        return { tint: "chart-2" };
      case "REVISION":
        return { tint: "destructive" };
      case "PENDING":
        return { tint: "chart-3" };
      case "DRAFT":
        return { tint: "chart-1" };
      default:
        return { variant: "muted" };
    }
  };

  return (
    <TooltipProvider>
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-background px-3 sm:px-4 z-20">
        {/* Left: Navigation, Badges & Breadcrumbs */}
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <SidebarTrigger className="-ml-1 shrink-0 md:hidden" />

          {onToggleSidebar && (
            <Button
              type="button"
              variant="quiet"
              size="icon"
              onClick={onToggleSidebar}
              className="size-8 cursor-pointer shrink-0"
              title={isSidebarOpen ? "Collapse Outline" : "Expand Outline"}
              aria-label={isSidebarOpen ? "Collapse Outline" : "Expand Outline"}
            >
              {isSidebarOpen ? (
                <PanelLeftClose className="size-4" />
              ) : (
                <PanelLeftOpen className="size-4" />
              )}
            </Button>
          )}

          {/* Scope / Entity Badge */}
          {(entityCode || entityType) && (
            <Badge
              variant="outline"
              tint="chart-3"
              mono
              bold
              className="hidden shrink-0 sm:inline-flex"
            >
              {entityCode || entityType}
            </Badge>
          )}

          {/* Breadcrumb path */}
          <div className="flex min-w-0 items-center gap-1.5 text-sm">
            <Link
              href={breadcrumbHref}
              className="hidden truncate font-semibold text-foreground transition-colors hover:text-muted-foreground sm:inline"
            >
              {breadcrumbLabel}
            </Link>
            <span className="hidden shrink-0 text-muted-foreground sm:inline">/</span>
            <span className="hidden truncate font-medium text-foreground sm:inline sm:max-w-xs md:max-w-md">
              {title}
            </span>
          </div>

          {/* Status Badge */}
          {status && status.toUpperCase() !== "DRAFT" && (
            <Badge
              variant="outline"
              {...getStatusBadgeStyle(status)}
              size="pill"
              bold
              capitalize
              className="hidden md:inline-flex shrink-0"
            >
              {status.toLowerCase()}
            </Badge>
          )}

          {metadata}
        </div>

        {/* Right: Actions, SAM, Live Preview, and Save/Submit */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* SAM Trigger */}
          {onToggleAi && (
            <WorkspaceHeaderAiToggle
              isOpen={isAiOpen ?? false}
              isGenerating={isAiGenerating}
              pendingCount={pendingAiCount}
              onToggle={onToggleAi}
            />
          )}

          {/* Live Split Document Preview Toggle */}
          {onTogglePreview && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={onTogglePreview}
                  aria-label={isPreviewOpen ? "Hide Live Preview" : "Split Live Preview"}
                  className="size-8 cursor-pointer"
                >
                  {isPreviewOpen ? (
                    <Eye className="size-4" />
                  ) : (
                    <EyeOff className="size-4 text-muted-foreground" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent sideOffset={8}>
                {isPreviewOpen ? "Hide preview" : "Show document preview"}
              </TooltipContent>
            </Tooltip>
          )}

          {downloadMenu}

          {extraActions}

          {/* Save Button */}
          {/* NOTE: do not gate on hasChanges — autosave resets the dirty
              baseline on blur/every few seconds, so hasChanges is almost
              always false here and the button would be permanently
              disabled. Manual save is idempotent, matching the footer. */}
          {saveState && !readOnly && (
            <Button
              type="button"
              variant="outline"
              onClick={saveState.onSave}
              disabled={saveState.isSaving}
              className="cursor-pointer"
            >
              {saveState.isSaving ? (
                <Spinner className="size-4" />
              ) : (
                <Save className="size-4 text-muted-foreground" />
              )}
              <span className="hidden sm:inline">
                {saveState.isSaving
                  ? "Saving…"
                  : saveState.hasChanges
                    ? "Save Changes"
                    : "Save Draft"}
              </span>
            </Button>
          )}

          {/* Submit Action (e.g. Submit for Review) */}
          {submitAction && !readOnly && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span tabIndex={submitAction.disabled ? 0 : undefined} className="inline-flex">
                  <Button
                    type="button"
                    onClick={submitAction.onSubmit}
                    disabled={submitAction.isSubmitting || submitAction.disabled}
                    className="cursor-pointer"
                  >
                    {submitAction.isSubmitting ? (
                      <Spinner className="size-4" />
                    ) : (
                      <Send className="size-4" />
                    )}
                    <span className="hidden sm:inline">
                      {submitAction.isSubmitting
                        ? "Submitting…"
                        : submitAction.label || "Submit for Review"}
                    </span>
                  </Button>
                </span>
              </TooltipTrigger>
              {submitAction.disabled && submitAction.disabledReason ? (
                <TooltipContent sideOffset={8} className="max-w-64">
                  {submitAction.disabledReason}
                </TooltipContent>
              ) : null}
            </Tooltip>
          )}
        </div>
      </header>
    </TooltipProvider>
  );
}
