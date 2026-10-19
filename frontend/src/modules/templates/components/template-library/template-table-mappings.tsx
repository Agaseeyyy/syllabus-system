import {
  getGradingColumnRole,
  getRequirementColumnRole,
  type GradingColumnRole, type GradingRowBinding,
  type RequirementColumnRole, type RequirementRowBinding,
  TEMPLATE_SECTION_ROLES, TEMPLATE_COLUMN_ROLES, type TemplateSemanticRole,
  type TemplateAlignment,
} from "@syllabus-system/shared";
import { ChevronDown } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { CollapsibleContent, CollapsibleTrigger } from "@/shared/components/ui/collapsible";
import { Field, FieldGroup, FieldLabel } from "@/shared/components/ui/field";
import { Badge } from "@/shared/components/ui/badge";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import type { CanvasLoop, CanvasLoopColumn } from "./template-canvas-primitives";
import { TemplateSemanticRoleField } from "./template-semantic-role-field";
import { TemplateAlignmentSelect } from "./template-alignment-select";

const gradingLabels = { classStanding: "Class Standing", examination: "Examination", project: "Project", total: "Total", template: "Assessment" };

export function getPolicyCellPlaceholder(loop: CanvasLoop, index: number, field: CanvasLoopColumn): string {
  const fields = loop.fields ?? [];
  if (loop.binding === "course_requirements") {
    const binding = loop.requirementRowBindings?.[index];
    const label = binding === "midterm" ? "Midterm" : binding === "final" ? "Final" : "Period";
    const role = getRequirementColumnRole(field);
    return role === "period" ? `[${label} label]` : role === "timeframe" ? `[${label} timeframe]` : `[${field.label || field.name}]`;
  }
  const binding = loop.gradingRowBindings?.[index];
  const label = binding ? gradingLabels[binding] : "Assessment";
  const role = getGradingColumnRole(field);
  if (role === "percentage") return `[${label} percentage]`;
  if (role === "category" || binding === "total") return label;
  const description = fields.find(column => getGradingColumnRole(column) === "description");
  const placeholder = description?.label || "Description";
  return role === "criteria" ? `${label} ([${placeholder}])` : `[${placeholder}]`;
}

export function TemplateTableMappingsTrigger() {
  return <CollapsibleTrigger asChild><Button variant="outline" size="sm" className="group">Table mappings<ChevronDown className="size-4 transition-transform group-data-[state=open]:rotate-180" /></Button></CollapsibleTrigger>;
}

export function TemplateTableMappings({ loop, onSemanticRoleChange, onFieldAlignmentChange, onRequirementColumnRoleChange, onRequirementRowBindingChange, onGradingColumnRoleChange, onGradingRowBindingChange }: {
  onFieldAlignmentChange?: (fieldName: string, alignment: TemplateAlignment | undefined, loopName?: string) => void;
  loop: CanvasLoop;
  onSemanticRoleChange: (id: string, role: TemplateSemanticRole) => void;
  onRequirementColumnRoleChange: (loopName: string, fieldName: string, role: RequirementColumnRole) => void;
  onRequirementRowBindingChange: (loopName: string, index: number, binding: RequirementRowBinding) => void;
  onGradingColumnRoleChange: (loopName: string, fieldName: string, role: GradingColumnRole) => void;
  onGradingRowBindingChange: (loopName: string, index: number, binding: GradingRowBinding) => void;
}) {
  const requirements = loop.binding === "course_requirements";
  const policyTable = requirements || loop.binding === "grading_system";
  const fields = (loop.fields ?? []).filter(field => !field.name.startsWith("show_"));
  const rows = loop.templateRows ?? loop.exampleRows ?? [];
  const roles = requirements
    ? [["period", "Period label from Settings"], ["timeframe", "Timeframe from Settings"], ["tasks", "Instructor content"]]
    : [["category", "Category (fixed)"], ["percentage", "Course percentage (fixed)"], ["criteria", "Criteria and description (editable)"], ["description", "Description (editable)"]];
  const bindings = requirements
    ? [["midterm", "Midterm"], ["final", "Final Term"], ["template", "Keep this template row"]]
    : [["classStanding", "Class standing weight"], ["examination", "Examination weight"], ["project", "Project weight"], ["total", "Total"], ["template", "Keep this template row"]];
  return (
    <CollapsibleContent>
        <p className="my-3 text-xs text-muted-foreground">Map this table’s purpose and each column’s meaning. Labels can use any wording. Saving confirms these mappings for generation and validation.</p>
        <FieldGroup className="sm:grid sm:grid-cols-2">
          {onFieldAlignmentChange && fields.map(field => <TemplateAlignmentSelect key={`alignment-${field.name}`}
            label={field.label || field.name} value={field.defaultAlignment}
            onChange={alignment => onFieldAlignmentChange(field.name, alignment, loop.name)} />)}
          {loop.semantic && <TemplateSemanticRoleField mapping={loop.semantic} label="Table purpose" roles={TEMPLATE_SECTION_ROLES} onChange={onSemanticRoleChange} />}
          {fields.map(field => {
            const id = `table-role-${loop.name}-${field.name}`;
            if (field.semantic) return <TemplateSemanticRoleField key={field.semantic.id} mapping={field.semantic}
              label={field.label || field.name} roles={TEMPLATE_COLUMN_ROLES} onChange={onSemanticRoleChange} />;
            if (!policyTable) return null;
            return <Field key={field.name}>
              <FieldLabel htmlFor={id}>{field.label || field.name}</FieldLabel>
              <Select value={(requirements ? getRequirementColumnRole(field) : getGradingColumnRole(field)) ?? ""}
                onValueChange={value => requirements ? onRequirementColumnRoleChange(loop.name, field.name, value as RequirementColumnRole) : onGradingColumnRoleChange(loop.name, field.name, value as GradingColumnRole)}>
                <SelectTrigger id={id} className="w-full"><SelectValue placeholder="Choose column role" /></SelectTrigger>
                <SelectContent><SelectGroup>{roles.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectGroup></SelectContent>
              </Select>
            </Field>;
          })}
          {policyTable && rows.map((_, index) => {
            const id = `table-row-${loop.name}-${index}`;
            const configured = requirements ? loop.requirementRowBindings?.[index] : loop.gradingRowBindings?.[index];
            const binding = configured;
            const label = binding ? (requirements
              ? ({ midterm: "Midterm", final: "Final term", template: "Keep template value" } satisfies Record<RequirementRowBinding, string>)[binding as RequirementRowBinding]
              : gradingLabels[binding as GradingRowBinding]) : null;
            if (binding) return <Field key={id}>
              <FieldLabel>Row {index + 1}</FieldLabel>
              <div className="flex min-h-9 items-center gap-2">
                <Badge variant="outline">{label}</Badge>
                <span className="text-xs text-muted-foreground">Mapped</span>
              </div>
            </Field>;
            return <Field key={id}>
              <FieldLabel htmlFor={id}>Row {index + 1}</FieldLabel>
              <Select value="" onValueChange={value => requirements ? onRequirementRowBindingChange(loop.name, index, value as RequirementRowBinding) : onGradingRowBindingChange(loop.name, index, value as GradingRowBinding)}>
                <SelectTrigger id={id} className="w-full"><SelectValue placeholder="Choose row role" /></SelectTrigger>
                <SelectContent><SelectGroup>{bindings.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectGroup></SelectContent>
              </Select>
            </Field>;
          })}
        </FieldGroup>
    </CollapsibleContent>
  );
}
