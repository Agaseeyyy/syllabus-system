"use client";

import type { ComponentPropsWithRef } from "react";
import Link from "next/link";
import {
  Eye,
  EyeOff,
  Bot,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Spinner } from "@/shared/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { FormSubmitButton } from "@/shared/components/forms/form-submit-button";
import { cn } from "@/shared/utils/utils";
import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";
import type { Template } from "@/modules/templates/types/template";

type TemplateStructureHeaderProps = {
  template: Template;
  backHref: string;
  isSidebarOpen: boolean;
  onToggleSidebar: () => void;
  isPreviewOpen: boolean;
  onTogglePreview: () => void;
  isReanalyzing: boolean;
  loading: boolean;
  hasConfig: boolean;
  structure: TemplateStructure;
  lockedFields: LockedFieldsState;
  defaultFields: LockedFieldsState;
  onReanalyze: () => void;
  formAction: ComponentPropsWithRef<"form">["action"];
};

export function TemplateStructureHeader({
  template,
  backHref,
  isSidebarOpen,
  onToggleSidebar,
  isPreviewOpen,
  onTogglePreview,
  isReanalyzing,
  loading,
  hasConfig,
  structure,
  lockedFields,
  defaultFields,
  onReanalyze,
  formAction,
}: TemplateStructureHeaderProps) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-background px-3 sm:px-4">
      {/* Left: Navigation & Document Path */}
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onToggleSidebar}
          className="-ml-1 size-8 shrink-0 text-muted-foreground hover:text-foreground cursor-pointer"
          title={isSidebarOpen ? "Collapse Outline" : "Expand Outline"}
          aria-label={isSidebarOpen ? "Collapse Outline" : "Expand Outline"}
        >
          {isSidebarOpen ? (
            <PanelLeftClose className="size-4" />
          ) : (
            <PanelLeftOpen className="size-4" />
          )}
        </Button>

        <Badge
          variant="outline"
          className="hidden shrink-0 border-border font-mono text-xs font-bold text-muted-foreground sm:inline-flex"
        >
          TEMPLATE
        </Badge>

        <div className="flex min-w-0 items-center gap-1.5 text-sm">
          <Link
            href={backHref}
            className="truncate font-semibold text-foreground transition-colors hover:text-muted-foreground"
          >
            Template Library
          </Link>
          <span className="shrink-0 text-muted-foreground">/</span>
          <span className="truncate font-medium text-foreground max-w-[200px] md:max-w-md">
            {template.name}
          </span>
        </div>

        <Badge
          variant="outline"
          className={cn(
            "hidden md:inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold capitalize",
            template.status === "active"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400"
              : "bg-muted text-muted-foreground",
          )}
        >
          {template.status}
        </Badge>
      </div>

      {/* Right: Actions & Primary Save CTA */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {/* Re-analyze with AI Tooltip Button */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onReanalyze}
              disabled={loading}
              aria-label="Re-analyze with AI"
              className="size-8 cursor-pointer"
            >
              {isReanalyzing ? (
                <Spinner className="size-4" />
              ) : (
                <Bot className="size-4 text-muted-foreground hover:text-foreground" />
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent sideOffset={8}>
            {isReanalyzing ? "Re-analyzing…" : "Re-analyze with AI"}
          </TooltipContent>
        </Tooltip>

        {/* Split Document Preview Tooltip Button */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onTogglePreview}
              aria-label={isPreviewOpen ? "Hide Preview" : "Split Preview"}
              className={cn("size-8 cursor-pointer", isPreviewOpen && "bg-muted text-foreground")}
            >
              {isPreviewOpen ? (
                <Eye className="size-4" />
              ) : (
                <EyeOff className="size-4 text-muted-foreground hover:text-foreground" />
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent sideOffset={8}>
            {isPreviewOpen ? "Hide Document Preview" : "Show Split Preview"}
          </TooltipContent>
        </Tooltip>

        {/* Save Configuration Form Action */}
        <form id="save-template-form" action={formAction}>
          <input
            type="hidden"
            name="structure"
            value={JSON.stringify(structure)}
          />
          <input
            type="hidden"
            name="lockedFields"
            value={JSON.stringify(lockedFields)}
          />
          <input
            type="hidden"
            name="defaultFields"
            value={JSON.stringify(defaultFields)}
          />
          <FormSubmitButton
            idleText="Save Configuration"
            pendingText="Saving..."
            disabled={loading || !hasConfig}
            className="h-8 px-3 text-xs font-semibold"
          />
        </form>
      </div>
    </header>
  );
}
