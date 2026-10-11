import {
  getGradingColumnRole,
  getGradingRowBinding,
  type GradingColumnRole,
  type GradingRowBinding,
} from "@syllabus-system/shared";
import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import { cleanHtmlForDisplay } from "@/shared/utils/rich-text";

const gradingPlaceholders = [
  ["{{grading.classStanding}}", "[Class standing weight]"],
  ["{{grading.examination}}", "[Examination weight]"],
  ["{{grading.project}}", "[Project weight]"],
  ["{{grading.classStandingPercent}}%", "[Class standing percentage]"],
  ["{{grading.examinationPercent}}%", "[Examination percentage]"],
  ["{{grading.projectPercent}}%", "[Project percentage]"],
] as const;

function showGradingPlaceholders(content: string): string {
  return gradingPlaceholders.reduce(
    (result, [token, label]) => result.replaceAll(token, label),
    content,
  );
}
function storeGradingPlaceholders(content: string): string {
  return gradingPlaceholders.reduce((result, [token, label]) => {
    return result.replaceAll(label, token);
  }, content);
}

function getGradingRowLabel(binding: GradingRowBinding | null | undefined): string {
  switch (binding) {
    case "classStanding": return "Class Standing";
    case "examination": return "Examination";
    case "project": return "Project";
    case "total": return "Total";
    default: return "Assessment";
  }
}

function getDescriptionPlaceholder(fields: { name: string; label?: string; binding?: string }[]): string {
  const descriptionField = fields.find(field => getGradingColumnRole(field) === "description");
  const label = (descriptionField?.label || descriptionField?.name || "Description")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function CourseGradingComputationPreview({ content, onChange }: {
  content: string;
  onChange: (content: string) => void;
}) {
  return (
    <section className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        The template’s formula and formatting are preserved. Bracketed labels show where course grading weights will appear.
      </p>
      <RichTextEditor
        value={showGradingPlaceholders(content)}
        onChange={value => onChange(storeGradingPlaceholders(value))}
        showToolbar="external"
        fieldLabel="Grading computation"
      />
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer">How course weights are applied</summary>
        <p className="mt-2">Bracketed labels are filled automatically when a syllabus is created.</p>
        <p className="mt-2">LAB courses use 40/30/30. Non-LAB courses use 50/30/20. The course’s lab hours determine which weights apply.</p>
      </details>
    </section>
  );
}

export function CourseGradingTablePreview({ loop, onColumnRoleChange, onRowBindingChange }: {
  loop: {
    name: string;
    fields?: { name: string; label?: string; binding?: string }[];
    templateRows?: Record<string, string>[];
    exampleRows?: Record<string, string>[];
    gradingRowBindings?: (GradingRowBinding | null)[];
  };
  onColumnRoleChange: (loopName: string, fieldName: string, role: GradingColumnRole) => void;
  onRowBindingChange: (loopName: string, index: number, binding: GradingRowBinding) => void;
}) {
  const fields = loop.fields ?? [];
  const rows = loop.templateRows ?? loop.exampleRows ?? [];
  const hasDescriptions = fields.some(field => getGradingColumnRole(field) === "description");
  const descriptionPlaceholder = getDescriptionPlaceholder(fields);
  return (
    <section className="flex flex-col gap-3 rounded-md border p-4">
      <div>
        <h4 className="text-sm font-semibold">Grading table from this template</h4>
        <p className="mt-1 text-xs text-muted-foreground">Original rows and column order are preserved. Course weights fill the mapped percentage cells; instructors provide course-specific assessment criteria.</p>
      </div>
      {!rows.length ? <p className="text-sm text-warning">Reanalyze this template to extract its grading rows.</p> : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-left text-xs">
            <thead><tr className="border-b bg-muted/35">{fields.map(field => <th key={field.name} className="px-3 py-2 font-medium">{field.label || field.name}</th>)}</tr></thead>
            <tbody>{rows.map((row, index) => {
              const binding = loop.gradingRowBindings?.[index] ?? getGradingRowBinding(row, fields);
              return <tr key={index} className="border-b last:border-b-0">{fields.map(field => {
                const detectedRole = getGradingColumnRole(field);
                const role = detectedRole === "criteria" && hasDescriptions && field.binding !== "grading_criteria" ? "category" : detectedRole;
                const rowLabel = getGradingRowLabel(binding);
                return <td key={field.name} className="px-3 py-2 align-top">
                  {role === "percentage" && binding && binding !== "template"
                    ? <span className="text-primary">[{rowLabel} percentage]</span>
                    : role === "criteria" && binding !== "total"
                      ? <span>{rowLabel} [{descriptionPlaceholder}]</span>
                      : role === "description" && binding !== "total"
                        ? <span className="text-muted-foreground">[{descriptionPlaceholder}]</span>
                        : role === "category"
                          ? <span>{rowLabel}</span>
                          : <div dangerouslySetInnerHTML={{ __html: cleanHtmlForDisplay(row[field.name] ?? "") }} />}
                </td>;
              })}</tr>;
            })}</tbody>
          </table>
        </div>
      )}
      <details className="text-xs">
        <summary className="cursor-pointer text-muted-foreground">Review or correct grading mappings</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">{fields.map(field => {
          const detected = getGradingColumnRole(field);
          const role = detected === "criteria" && hasDescriptions && field.binding !== "grading_criteria" ? "category" : detected;
          return <label key={field.name} className="flex flex-col gap-1">
            <span>{field.label || field.name}</span>
            <select className="h-9 rounded-md border bg-background px-2" value={role ?? ""}
              onChange={event => onColumnRoleChange(loop.name, field.name, event.target.value as GradingColumnRole)}>
              <option value="" disabled>Choose column role</option>
              <option value="category">Template category (fixed)</option>
              <option value="percentage">Course percentage (fixed)</option>
              <option value="criteria">Criteria and description (editable)</option>
              <option value="description">Description (editable)</option>
            </select>
          </label>;
        })}</div>
        <div className="mt-4 flex flex-col gap-2">{rows.map((row, index) => {
          const binding = loop.gradingRowBindings?.[index] ?? getGradingRowBinding(row, fields);
          return <label key={index} className="grid gap-1 sm:grid-cols-2 sm:items-center">
            <span>Row {index + 1}: {getGradingRowLabel(binding)}{binding === "total" ? "" : ` [${descriptionPlaceholder}]`}</span>
            <select aria-label={`Weight for row ${index + 1}`} className="h-9 rounded-md border bg-background px-2"
              value={binding ?? ""}
              onChange={event => onRowBindingChange(loop.name, index, event.target.value as GradingRowBinding)}>
              <option value="" disabled>Review this row</option>
              <option value="classStanding">Class standing weight</option>
              <option value="examination">Examination weight</option>
              <option value="project">Project weight</option>
              <option value="total">Total</option>
              <option value="template">Keep template value</option>
            </select>
          </label>;
        })}</div>
      </details>
    </section>
  );
}
