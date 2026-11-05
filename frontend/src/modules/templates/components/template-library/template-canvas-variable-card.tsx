"use client";

import { createGradingComputationTemplate, TEMPLATE_SECTION_ROLES, type TemplateSemanticRole, type TemplateAlignment } from "@syllabus-system/shared";

import {
  Bot,
  Database,
  FileText,
  Lock,
  MoreHorizontal,
  ListChecks,
  Table as TableIcon,
  Trash2,
  Unlock,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { cn } from "@/shared/utils/utils";
import { toHeaderCase } from "js-convert-case";
import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type { TemplateDocumentSection } from "@/modules/templates/utils/template-document-sections";
import { CanvasEditableCell } from "./template-canvas-primitives";
import { getFieldBehaviorLabel } from "./field-behavior-label";
import type { TemplateChoiceList } from "@/modules/templates/types/template-structure";
import { CourseGradingComputationPreview } from "./course-grading-preview";
import { TemplateChoiceListSelect } from "./template-choice-list-select";
import { TemplateSemanticRoleField } from "./template-semantic-role-field";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/components/ui/collapsible";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/shared/components/ui/field";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { TemplateAlignmentSelect } from "./template-alignment-select";

type CanvasVariable = TemplateDocumentSection["variables"][number];

interface TemplateCanvasVariableCardProps {
  onFieldAlignmentChange?: (fieldName: string, alignment: TemplateAlignment | undefined, loopName?: string) => void;
  onSemanticRoleChange: (id: string, role: TemplateSemanticRole) => void;
  onReferencePurposeChange: (variableName: string, purpose: "bibliography" | "additional") => void;
  variable: CanvasVariable;
  displayLabel?: string | null;
  includesDesignation?: boolean;
  lockedFields: LockedFieldsState;
  previousLockedFields?: LockedFieldsState;
  activeCellKey: string | null;
  onActivateCell: (key: string) => void;
  onDeactivateCell: () => void;
  fontFamily?: string;
  onVariableValueChange: (variableName: string, value: string) => void;
  onToggleVariableLock: (variableName: string, locked: boolean) => void;
  selectionLists: TemplateChoiceList[];
  onVariableChoiceCatalogChange: (variableName: string, catalogKey: string | null) => void;
  onToggleVariableAiEnabled?: (variableName: string, enabled: boolean) => void;
  onVariableAiPromptHintChange?: (variableName: string, promptHint: string) => void;
  onReclassifyVariableToLoop?: (variableName: string) => void;
  onReclassifyVariableToStatic?: (variableName: string) => void;
  onSpotClassifyVariable?: (variableName: string) => void;
  onRemoveVariable?: (variableName: string) => void;
  spotClassifyingBlockId?: string | null;
}

export function TemplateCanvasVariableCard({
  variable,
  onSemanticRoleChange,
  onReferencePurposeChange,
  onFieldAlignmentChange,
  displayLabel,
  includesDesignation = false,
  lockedFields,
  previousLockedFields,
  activeCellKey,
  onActivateCell,
  onDeactivateCell,
  fontFamily,
  onVariableValueChange,
  onToggleVariableLock,
  selectionLists,
  onVariableChoiceCatalogChange,
  onToggleVariableAiEnabled,
  onVariableAiPromptHintChange,
  onReclassifyVariableToLoop,
  onReclassifyVariableToStatic,
  onSpotClassifyVariable,
  onRemoveVariable,
  spotClassifyingBlockId,
}: TemplateCanvasVariableCardProps) {
  const label = variable.label || toHeaderCase(variable.name);
  const isLocked = Boolean(variable.locked);
  const isAiEnabled = variable.aiConfig?.enabled !== false;
  const systemValue = (lockedFields[variable.name] as string) || "";
  const prevRaw = previousLockedFields?.[variable.name];
  const prevVal = typeof prevRaw === "string" ? prevRaw : "";
  const isManagedField = ["program", "course", "grading", "calendar"].includes(variable.valueSource ?? "");
  const showPrev = isLocked && !isManagedField && prevVal && prevVal !== systemValue;
  const hasTable = !isManagedField && systemValue.includes("<table");
  const displayedChoiceList = selectionLists.find((list) => list.key === variable.choiceCatalogKey);
  const isGradingComputation = variable.binding === "grading_computation" && variable.valueSource === "grading";
  const managedFieldMessage = variable.valueSource === "program"
    ? includesDesignation
      ? "Name and designation are filled from the selected program’s signatory settings."
      : "Filled from selected program settings."
    : variable.valueSource === "course"
      ? "Filled from the selected course record."
      : variable.valueSource === "grading"
        ? "Calculated from course laboratory hours and grading rules."
        : null;

  return (
    <div
      className={cn(
        "@container/card flex flex-col gap-2 rounded-lg border border-border/80 p-3 bg-card/60 transition-colors shadow-2xs col-span-1 min-w-0 max-w-full overflow-hidden",
        hasTable && "col-span-full sm:col-span-2 lg:col-span-3",
        isGradingComputation && "col-span-full",
        isLocked && !isManagedField && variable.valueSource !== "choice" && "border-primary/25 bg-card",
      )}
    >
      {/* Keep the field name on its own line so the controls cannot squeeze it. */}
      <div className="flex flex-col gap-2 border-b border-border/40 pb-2">
        {displayLabel !== null && (
          <div className="min-w-0 text-sm font-semibold leading-snug text-foreground whitespace-normal break-words">
            {displayLabel ?? label}
          </div>
        )}

        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {variable.valueSource && variable.valueSource !== "user" && variable.valueSource !== "template" ? (
            <Badge variant="outline" size="pill" className="shrink-0">
              {getFieldBehaviorLabel(variable.valueSource)}
            </Badge>
          ) : (
            <div
              role="radiogroup"
              aria-label="Field lock status"
              className="inline-flex items-center rounded-md border border-input bg-muted/40 p-0.5 text-xs select-none"
            >
              <button
                type="button"
                role="radio"
                aria-checked={isLocked}
                onClick={() => onToggleVariableLock(variable.name, true)}
                className={cn(
                  "flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium transition-all cursor-pointer",
                  isLocked
                    ? "bg-primary text-primary-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
                )}
                title="Lock as fixed template content"
              >
                <Lock className="size-2.5" />
                <span>Fixed</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={!isLocked}
                onClick={() => onToggleVariableLock(variable.name, false)}
                className={cn(
                  "flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium transition-all cursor-pointer",
                  !isLocked
                    ? "bg-background text-foreground shadow-xs font-semibold border border-border/60"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
                )}
                title="Make editable by faculty during syllabus authoring"
              >
                <Unlock className="size-2.5" />
                <span>Editable</span>
              </button>
            </div>
          )}

          <TemplateChoiceListSelect
            fieldName={label}
            binding={variable.binding}
            valueSource={variable.valueSource}
            catalogKey={variable.choiceCatalogKey}
            selectionLists={selectionLists}
            onChange={(key) => onVariableChoiceCatalogChange(variable.name, key)}
          />

          {!isLocked && onToggleVariableAiEnabled && (
            <button
              type="button"
              onClick={() => onToggleVariableAiEnabled(variable.name, !isAiEnabled)}
              className={cn(
                "size-7 rounded-md flex items-center justify-center transition-colors border cursor-pointer",
                isAiEnabled
                  ? "text-primary bg-primary/10 border-primary/30"
                  : "text-muted-foreground hover:bg-muted border-border/70",
              )}
              title={
                isAiEnabled
                  ? "AI Drafting Enabled (Click to disable)"
                  : "AI Drafting Disabled (Click to enable)"
              }
            >
              <Bot className="size-3.5" />
            </button>
          )}

          {/* More Actions / Reclassify / Delete Menu */}
          {(onReclassifyVariableToLoop ||
            onReclassifyVariableToStatic ||
            onSpotClassifyVariable ||
            onRemoveVariable) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="quiet"
                  size="icon-xs"
                  className="size-7 cursor-pointer"
                  aria-label="Field Options"
                >
                  <MoreHorizontal className="size-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel>Field Settings</DropdownMenuLabel>
                {onSpotClassifyVariable && (
                  <DropdownMenuItem
                    onClick={() => onSpotClassifyVariable(variable.name)}
                    disabled={Boolean(spotClassifyingBlockId)}
                    className="cursor-pointer"
                  >
                    <Bot className="size-3.5 text-primary" />
                    <span>Auto-Classify with AI</span>
                  </DropdownMenuItem>
                )}
                {onReclassifyVariableToLoop && (
                  <DropdownMenuItem
                    onClick={() => onReclassifyVariableToLoop(variable.name)}
                    className="cursor-pointer"
                  >
                    <TableIcon className="size-3.5" />
                    <span>Convert to Table / List</span>
                  </DropdownMenuItem>
                )}
                {onReclassifyVariableToStatic && (
                  <DropdownMenuItem
                    onClick={() => onReclassifyVariableToStatic(variable.name)}
                    className="cursor-pointer"
                  >
                    <FileText className="size-3.5 text-muted-foreground" />
                    <span>Set as Static Boilerplate</span>
                  </DropdownMenuItem>
                )}
                {onRemoveVariable && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => onRemoveVariable(variable.name)}
                      variant="destructive"
                      className="cursor-pointer"
                    >
                      <Trash2 className="size-3.5" />
                      <span>Remove Field</span>
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      {/* Field Content Body */}
      {(variable.semantic || onFieldAlignmentChange) && <Collapsible>
        <CollapsibleTrigger asChild><Button variant="outline" size="sm">Field mapping</Button></CollapsibleTrigger>
        <CollapsibleContent className="mt-3"><FieldGroup>
          {variable.semantic && <TemplateSemanticRoleField mapping={variable.semantic} label="Field purpose"
            roles={TEMPLATE_SECTION_ROLES.filter(role => role !== "learning_plan" && role !== "curriculum_matrix" && role !== "course_requirements")}
            onChange={onSemanticRoleChange} />}
          {variable.resourceContent !== "tools" && (variable.semantic?.role === "references" || ["references", "mixed"].includes(variable.resourceContent ?? "")) && <Field>
            <FieldLabel htmlFor={`reference-purpose-${variable.name}`}>Reference purpose</FieldLabel>
            <Select value={variable.referencePurpose ?? "bibliography"}
              onValueChange={value => onReferencePurposeChange(variable.name, value as "bibliography" | "additional")}>
              <SelectTrigger id={`reference-purpose-${variable.name}`} className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent><SelectGroup>
                <SelectItem value="bibliography">Complete bibliography</SelectItem>
                <SelectItem value="additional">Additional references</SelectItem>
              </SelectGroup></SelectContent>
            </Select>
            <FieldDescription>{variable.referencePurpose === "additional"
              ? "Weekly readings are tracked separately and need not appear in this section."
              : "All weekly catalog sources must appear in the bibliography. Existing templates keep this behavior until changed and saved."}</FieldDescription>
          </Field>}
          {onFieldAlignmentChange && <TemplateAlignmentSelect label={label} value={variable.defaultAlignment}
            onChange={alignment => onFieldAlignmentChange(variable.name, alignment)} />}
        </FieldGroup></CollapsibleContent>
      </Collapsible>}
      {isGradingComputation ? (
        <CourseGradingComputationPreview content={variable.gradingTemplate ?? createGradingComputationTemplate(variable.exampleContent ?? systemValue)} onChange={value => onVariableValueChange(variable.name, value)} />
      ) : isManagedField ? (
        <div className="flex items-start gap-2 rounded-md bg-muted/35 px-3 py-2.5 text-xs text-muted-foreground">
          <Database className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>{managedFieldMessage}</span>
        </div>
      ) : variable.valueSource === "choice" ? (
        <div className="flex flex-col gap-1.5 rounded-md bg-muted/35 px-3 py-2.5 text-xs">
          {displayedChoiceList ? (
            <>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <ListChecks className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                <span className="font-medium text-foreground">{displayedChoiceList.label}</span>
                {displayedChoiceList.optionCount !== undefined && (
                  <Badge variant="secondary" size="pill">{displayedChoiceList.optionCount} options</Badge>
                )}
              </div>
              {displayedChoiceList.optionPreview?.length ? (
                <p className="line-clamp-2 break-words text-muted-foreground">
                  {displayedChoiceList.optionPreview.join(" · ")}
                  {displayedChoiceList.optionCount !== undefined &&
                    displayedChoiceList.optionCount > displayedChoiceList.optionPreview.length &&
                    ` · +${displayedChoiceList.optionCount - displayedChoiceList.optionPreview.length} more`}
                </p>
              ) : null}
              <span className="text-muted-foreground">
                Instructors choose aligned values from this list when creating a syllabus.
              </span>
            </>
          ) : (
            <span className="text-muted-foreground">
              Choose a settings list above to provide reusable options during syllabus creation.
            </span>
          )}
          <span className="text-muted-foreground">
            {variable.required
              ? "A selection is required."
              : variable.choiceFallbackSource === "template"
                ? "If left blank, the fixed template content remains as the default."
                : "If left blank, this field stays empty."}
          </span>
        </div>
      ) : isLocked ? (
        <div className="flex flex-col gap-1.5 pt-0.5">
          <CanvasEditableCell
            defaultAlignment={variable.defaultAlignment}
            value={systemValue}
            isActive={activeCellKey === `var-${variable.name}`}
            onActivate={() => onActivateCell(`var-${variable.name}`)}
            onDeactivate={onDeactivateCell}
            onChange={(val) => onVariableValueChange(variable.name, val)}
            fontFamily={fontFamily}
            cellClassName="group/cell min-h-12 px-3 py-2 rounded-md cursor-pointer transition-all duration-150 flex items-start justify-between gap-2 border border-border/40 hover:border-border hover:bg-muted/40"
            contentClassName="rich-text-content text-xs text-foreground [&_p]:m-0 [&_p]:leading-relaxed keep-empty-line [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_u]:underline flex-1 min-w-0 overflow-x-auto"
            emptyHintClassName="flex items-center gap-1.5 opacity-70 text-xs"
            pencilClassName="size-3.5"
            emptyText={`Click to enter institutional default for ${label}...`}
            editorClassName="min-h-12 bg-background border-0"
            editorPlaceholder={`Enter institutional default for ${label}...`}
            editorFieldLabel={label}
          />
          {showPrev && (
            <div className="flex items-start gap-1.5 rounded-md border border-warning/30 bg-warning/10 p-2 text-xs text-warning">
              <span className="font-semibold shrink-0">Previous:</span>
              <span className="line-clamp-2 text-xs opacity-90">{prevVal}</span>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5 pt-0.5">
          {isAiEnabled ? (
            <div className="flex flex-col gap-1 rounded-md border border-dashed border-primary/30 bg-primary/5 p-2 text-xs">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-primary">
                <span className="flex items-center gap-1">
                  <Bot className="size-3" />
                  SAM Guidance
                </span>
                <span className="text-xs text-muted-foreground font-normal">
                  Faculty authors with AI assistance
                </span>
              </div>
              <input
                type="text"
                value={variable.aiConfig?.promptHint ?? ""}
                onChange={(e) => onVariableAiPromptHintChange?.(variable.name, e.target.value)}
                placeholder="Prompt guidance (e.g. Draft 3-5 measurable outcomes following Bloom's taxonomy)..."
                className="w-full rounded border border-border/80 bg-background px-2 py-1 text-xs text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
              />
            </div>
          ) : (
            <div className="rounded border border-dashed border-border/70 bg-muted/20 px-2.5 py-1.5 text-xs text-muted-foreground flex items-center justify-between">
              <span>Faculty will enter this field when drafting syllabus.</span>
              <span className="text-xs text-muted-foreground">AI disabled</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
