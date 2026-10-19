"use client";

import { Code } from "lucide-react";

import { cn, toSafeHeaderCase } from "@/shared/utils/utils";
import { Switch } from "@/shared/components/ui/switch";
import { Badge } from "@/shared/components/ui/badge";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";
import { getFieldBehaviorLabel } from "./field-behavior-label";

type LoopColumnField = TemplateStructure["loops"][number]["fields"][number];

export function LoopColumnLockCard({
  field,
  onToggle,
}: {
  field: LoopColumnField;
  onToggle: (fieldName: string, locked: boolean) => void;
}) {
  const isLocked = field.locked;
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-xl border p-4 shadow-sm transition-colors",
        isLocked ? "bg-primary/5 border-primary/20" : "bg-card",
      )}
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={cn(
              "rounded-lg p-2 transition-colors shrink-0",
              isLocked ? "bg-primary/20 text-primary" : "bg-muted text-muted-foreground"
            )}
          >
            <Code className="size-4" />
          </div>
          <div className="flex flex-col min-w-0">
            <span
              className="text-sm font-semibold text-foreground truncate"
              title={field.label || toSafeHeaderCase(field.name)}
            >
              {field.label || toSafeHeaderCase(field.name)}
            </span>
            <span className="text-xs text-muted-foreground truncate">
              {isLocked ? "Locked Column" : "Editable Column"}
            </span>
          </div>
        </div>
        {field.valueSource && field.valueSource !== "template" && field.valueSource !== "user" ? (
          <Badge variant="outline" size="pill">
            {getFieldBehaviorLabel(field.valueSource)}
          </Badge>
        ) : (
          <Switch
            checked={isLocked}
            onCheckedChange={(checked) => onToggle(field.name, checked)}
            className="scale-90"
          />
        )}
      </div>
    </div>
  );
}
