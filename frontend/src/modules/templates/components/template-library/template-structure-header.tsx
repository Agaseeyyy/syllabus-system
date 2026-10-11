"use client";

import type { ComponentPropsWithRef } from "react";
import Link from "next/link";
import { Eye, EyeOff, Bot, Save, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Spinner } from "@/shared/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";
import { FormSubmitButton } from "@/shared/components/forms/form-submit-button";
import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";
import type { Template } from "@/modules/templates/types/template";
import { PublishTemplateButton } from "./publish-template-button";

type TemplateStructureHeaderProps = {
  // null renders the same geometry with placeholder strips so the Suspense
  // fallback can mount the real header and phantom-ui measures actual DOM.
  template: Pick<Template, "id" | "name" | "status" | "structure" | "readiness"> | null;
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
  isPublicationDisabled?: boolean;
  isSaveDisabled?: boolean;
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
  isPublicationDisabled = false,
  isSaveDisabled = false,
}: TemplateStructureHeaderProps) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-background px-3 sm:px-4">
      {/* Left: Navigation & Document Path */}
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <Button
          type="button"
          variant="quiet"
          size="icon"
          onClick={onToggleSidebar}
          className="-ml-1 size-8 shrink-0 cursor-pointer"
          title={isSidebarOpen ? "Collapse Outline" : "Expand Outline"}
          aria-label={isSidebarOpen ? "Collapse Outline" : "Expand Outline"}
        >
          {isSidebarOpen ? (
            <PanelLeftClose className="size-4" />
          ) : (
            <PanelLeftOpen className="size-4" />
          )}
        </Button>

        <Badge variant="muted" mono bold className="hidden shrink-0 sm:inline-flex">
          TEMPLATE
        </Badge>

        <div className="flex min-w-0 items-center gap-1.5 text-sm">
          <Link
            href={backHref}
            className="hidden truncate font-semibold text-foreground transition-colors hover:text-muted-foreground sm:inline"
          >
            Template Library
          </Link>
          <span className="hidden shrink-0 text-muted-foreground sm:inline">/</span>
          {template ? (
            <span className="hidden truncate font-medium text-foreground sm:inline sm:max-w-50 md:max-w-md">
              {template.name}
            </span>
          ) : (
            <span
              aria-hidden
              className="h-4 w-40 min-w-0 shrink-0 rounded-sm bg-muted/60"
            />
          )}
        </div>

        {template ? (
          <Badge
            variant={template.status === "active" ? "outline" : "muted"}
            tint={template.status === "active" ? "chart-2" : undefined}
            size="pill"
            bold
            capitalize
            className="hidden md:inline-flex"
          >
            {template.status}
          </Badge>
        ) : (
          <span
            aria-hidden
            className="hidden h-5 w-16 shrink-0 rounded-full border border-border/60 md:block"
          />
        )}
      </div>

      {/* Right: Actions & Primary Save CTA */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {/* Split Document Preview Tooltip Button */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={isPreviewOpen ? "secondary" : "ghost"}
              size="icon"
              onClick={onTogglePreview}
              aria-label={isPreviewOpen ? "Hide Preview" : "Split Preview"}
              className="size-8 cursor-pointer"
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

        {/* Re-analyze with AI */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="outline"
              onClick={onReanalyze}
              disabled={loading}
              aria-label="Re-analyze with AI"
              className="cursor-pointer"
            >
              {isReanalyzing ? (
                <Spinner className="size-4" />
              ) : (
                <Bot className="size-4 text-muted-foreground" />
              )}
              <span className="hidden sm:inline">
                {isReanalyzing ? "Analyzing…" : "Reanalyze"}
              </span>
            </Button>
          </TooltipTrigger>
          <TooltipContent sideOffset={8}>
            {isReanalyzing ? "Re-analyzing…" : "Re-analyze with AI"}
          </TooltipContent>
        </Tooltip>

        {template && template.status !== "active" && (
          <PublishTemplateButton
            templateId={template.id}
            disabled={loading || isPublicationDisabled || !template.structure?.compiled || template.readiness?.ready === false}
          />
        )}

        {/* Save Configuration Form Action */}
        <form id="save-template-form" action={formAction}>
          <input type="hidden" name="structure" value={JSON.stringify(structure)} />
          <input type="hidden" name="lockedFields" value={JSON.stringify(lockedFields)} />
          <input type="hidden" name="defaultFields" value={JSON.stringify(defaultFields)} />
          <FormSubmitButton
            idleText="Save Configuration"
            pendingText="Saving..."
            icon={<Save data-icon="inline-start" />}
            disabled={loading || !hasConfig || isSaveDisabled}
            title={isSaveDisabled ? "Re-analyze the new revision and mark its changes reviewed before saving." : undefined}
          />
        </form>
      </div>
    </header>
  );
}
