"use client";

import { useCallback } from "react";
import { format } from "date-fns";
import { Download, Settings2 } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/shared/components/ui/sheet";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Separator } from "@/shared/components/ui/separator";
import { getStructureAndLockedFields } from "@/modules/templates/actions/get-structure-and-locked-fields.action";
import { TemplateStructure } from "@/modules/templates/types/template-structure";
import {
  TemplateSheetBody,
  TemplateSheetEmptyState,
  TemplateSheetLoadingState,
} from "./template-sheet-state";
import { useTemplateConfiguration } from "@/modules/templates/hooks/use-template-configuration";
import { API_BASE_URL } from "@/shared/config/constants";

// Reusing the type from TemplateDataTable for the mock type
type TemplateDetailSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  refreshKey?: number;
  template?: {
    id: string;
    name: string;
    description: string | null;
    status: string;
    createdAt: string;
    updatedAt: string;
    modifiedBy: string;
  };
  onConfigureClick: () => void;
};

export function TemplateDetailSheet({
  open,
  onOpenChange,
  refreshKey,
  template,
  onConfigureClick,
}: TemplateDetailSheetProps) {
  const templateId = template?.id;

  const loadStructure = useCallback(async (nextTemplateId: string) => {
    const result = await getStructureAndLockedFields(nextTemplateId);
    if (!result.success) return null;
    return result.structure;
  }, []);

  const { data: structure, loading } =
    useTemplateConfiguration<TemplateStructure>({
      open,
      templateId,
      load: loadStructure,
      refreshKey,
    });

  if (!template) return null;

  const hasStructure =
    ((structure?.variables.length ?? 0) > 0) ||
    ((structure?.loops.length ?? 0) > 0);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-md overflow-y-auto w-full p-0 flex flex-col">
        <div className="p-6 pb-4">
          <SheetHeader className="text-left space-y-2">
            <div className="flex items-start justify-between gap-4">
              <SheetTitle className="text-xl">{template.name}</SheetTitle>
            </div>
            <SheetDescription>
              {template.description || "No description provided."}
            </SheetDescription>
          </SheetHeader>
        </div>

        <Separator />

        <div className="flex flex-1 flex-col gap-6 p-6">
          {/* Metadata Section */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">
                Status
              </p>
              <Badge variant="secondary" className="capitalize">
                {template.status}
              </Badge>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">
                Last Modified
              </p>
              <p className="text-sm">
                {format(new Date(template.updatedAt), "MMM d, yyyy")}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">
                Created
              </p>
              <p className="text-sm">
                {format(new Date(template.createdAt), "MMM d, yyyy")}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">
                Modified By
              </p>
              <p className="text-sm">{template.modifiedBy || "Unknown"}</p>
            </div>
          </div>

          <Separator />

          {/* Structure Summary Section */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h4 className="text-sm font-semibold">Template Structure</h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Extracted variables and configuration
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (templateId) {
                      window.open(`${API_BASE_URL}/v1/templates/${templateId}/download`, "_blank");
                    }
                  }}
                  className="gap-2"
                >
                  <Download className="size-3.5" />
                  Download DOCX
                </Button>
                <Button
                  variant="outline"
                  onClick={onConfigureClick}
                  className="gap-2"
                >
                  <Settings2 className="size-3.5" />
                  Configure
                </Button>
              </div>
            </div>

            <TemplateSheetBody>
              {loading ? (
                <TemplateSheetLoadingState />
              ) : hasStructure && structure ? (
                <div className="space-y-4 rounded-md border bg-muted/30 p-4">
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Variables
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {structure.variables.map((v) => (
                        <Badge
                          key={v.name}
                          variant={v.locked ? "default" : "secondary"}
                          className="font-mono text-[11px] font-normal"
                        >
                          {v.name}{" "}
                          {v.locked && (
                            <span className="ml-1 opacity-50">(locked)</span>
                          )}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  {structure.loops.length > 0 ? (
                    <div>
                      <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Loops
                      </p>
                      <div className="space-y-2">
                        {structure.loops.map((loop) => (
                          <div key={loop.name} className="flex gap-2">
                            <Badge
                              variant="secondary"
                              className="border-amber-500/20 bg-amber-500/10 font-mono text-[11px] font-normal text-amber-700 dark:text-amber-400"
                            >
                              #{loop.name}
                            </Badge>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {loop.fields.map((f) => (
                                <span
                                  key={f.name}
                                  className="rounded border bg-background px-1.5 py-0.5 font-mono text-xs text-muted-foreground"
                                >
                                  {f.name}
                                </span>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : (
                <TemplateSheetEmptyState
                  title="No structure found"
                  description="This template does not expose any extracted variables or loops yet."
                />
              )}
            </TemplateSheetBody>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
