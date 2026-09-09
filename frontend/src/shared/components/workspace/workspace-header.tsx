"use client";

import React from "react";
import Link from "next/link";
import {
  PanelLeftClose,
  PanelLeftOpen,
  Eye,
  EyeOff,
  Bot,
  Save,
  Send,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Spinner } from "@/shared/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { cn } from "@/shared/utils/utils";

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
  hasPendingAi?: boolean;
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
  hasPendingAi = false,
  downloadMenu,
  saveState,
  submitAction,
  extraActions,
  readOnly = false,
}: WorkspaceHeaderProps) {
  const getStatusBadgeStyle = (st?: string) => {
    switch (st?.toUpperCase()) {
      case "ACTIVE":
      case "APPROVED":
        return "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400";
      case "REVISION":
        return "bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-400";
      case "PENDING":
        return "bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-400";
      case "DRAFT":
        return "bg-sky-500/10 border-sky-500/30 text-sky-700 dark:text-sky-400";
      default:
        return "bg-muted text-muted-foreground";
    }
  };

  return (
    <TooltipProvider>
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-background px-3 sm:px-4 z-20">
        {/* Left: Navigation, Badges & Breadcrumbs */}
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          {onToggleSidebar && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onToggleSidebar}
              className="size-8 text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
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
              className="hidden shrink-0 border-chart-3/30 bg-chart-3/10 text-chart-3 font-mono text-xs font-bold sm:inline-flex"
            >
              {entityCode || entityType}
            </Badge>
          )}

          {/* Breadcrumb path */}
          <div className="flex min-w-0 items-center gap-1.5 text-sm">
            <Link
              href={breadcrumbHref}
              className="truncate font-semibold text-foreground transition-colors hover:text-muted-foreground"
            >
              {breadcrumbLabel}
            </Link>
            <span className="shrink-0 text-muted-foreground">/</span>
            <span className="truncate font-medium text-foreground max-w-[180px] sm:max-w-xs md:max-w-md">
              {title}
            </span>
          </div>

          {/* Status Badge */}
          {status && status.toUpperCase() !== "DRAFT" && (
            <Badge
              variant="outline"
              className={cn(
                "hidden md:inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold capitalize shrink-0",
                getStatusBadgeStyle(status)
              )}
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
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={onToggleAi}
                  aria-label={isAiOpen ? "Close SAM" : "Open SAM"}
                  className={cn(
                    "size-8 cursor-pointer relative",
                    isAiOpen && "bg-primary/10 text-primary border border-primary/20"
                  )}
                >
                  {isAiGenerating ? (
                    <Spinner className="size-4 text-primary" />
                  ) : (
                    <Bot
                      className={cn(
                        "size-4",
                        isAiOpen
                          ? "text-primary"
                          : hasPendingAi
                          ? "text-primary animate-pulse"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    />
                  )}
                  {hasPendingAi && (
                    <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-primary ring-2 ring-background" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent sideOffset={8}>
                {isAiGenerating
                  ? "AI is drafting content…"
                  : hasPendingAi
                  ? "Review pending AI suggestions."
                  : isAiOpen
                  ? "Close SAM"
                  : "Open SAM"}
              </TooltipContent>
            </Tooltip>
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
                  className={cn(
                    "size-8 cursor-pointer",
                    isPreviewOpen && "bg-muted text-foreground"
                  )}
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
              size="sm"
              onClick={saveState.onSave}
              disabled={saveState.isSaving}
              className="h-8 px-2.5 sm:px-3 text-xs font-semibold cursor-pointer gap-1.5"
            >
              {saveState.isSaving ? (
                <Spinner className="size-3.5" />
              ) : (
                <Save className="size-3.5 text-muted-foreground" />
              )}
              <span className="hidden sm:inline">
                {saveState.isSaving ? "Saving…" : "Save"}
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
                    size="sm"
                    onClick={submitAction.onSubmit}
                    disabled={submitAction.isSubmitting || submitAction.disabled}
                    className="h-8 px-3 text-xs font-semibold cursor-pointer gap-1.5"
                  >
                    {submitAction.isSubmitting ? (
                      <Spinner className="size-3.5" />
                    ) : (
                      <Send className="size-3.5" />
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
