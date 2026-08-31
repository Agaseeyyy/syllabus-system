import { Controller } from "react-hook-form";
import { Lock } from "lucide-react";

import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/shared/components/ui/field";
import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import { cn, toSafeHeaderCase } from "@/shared/utils/utils";
import type { LoopEditorProps, SyllabusPath } from "@/modules/syllabus/types/syllabus-section";

type LoopRowFieldsProps = LoopEditorProps & {
  rowIndex: number;
  visibleFieldNames?: string[];
};

export function LoopRowFields({
  section,
  control,
  rowIndex,
  visibleFieldNames,
}: LoopRowFieldsProps) {
  const visibleFields = visibleFieldNames
    ? section.fields.filter((field) => visibleFieldNames.includes(field.name))
    : section.fields;

  return (
    <FieldGroup className="grid w-full grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
      {visibleFields.map((templateField) => {
        const label = templateField.label || toSafeHeaderCase(templateField.name);
        const name =
          `contents.${section.id}.${rowIndex}.${templateField.name}` as SyllabusPath;
        const isLocked = Boolean(templateField.locked);

        return (
          <Controller
            key={templateField.name}
            name={name}
            control={control}
            render={({ field, fieldState }) => {
              const strVal = String(field.value ?? "");
              const hasTable = strVal.includes("<table");
              return (
                <Field
                  data-invalid={fieldState.invalid}
                  className={cn("min-w-0", hasTable && "col-span-full sm:col-span-2")}
                >
                  <FieldLabel htmlFor={field.name} className="flex items-center gap-1.5">
                    <span>{label}</span>
                    {isLocked ? (
                      <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
                        <Lock className="size-3" />
                        (Locked)
                      </span>
                    ) : null}
                  </FieldLabel>
                  {isLocked ? (
                    <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm text-foreground">
                      <div dangerouslySetInnerHTML={{ __html: strVal || "—" }} />
                    </div>
                  ) : (
                    <RichTextEditor
                      value={strVal}
                      onChange={field.onChange}
                      placeholder={`Enter ${label.toLowerCase()}`}
                      variant={hasTable ? "default" : "inline"}
                    />
                  )}
                  {fieldState.invalid ? (
                    <FieldError errors={[fieldState.error]} />
                  ) : null}
                </Field>
              );
            }}
          />
        );
      })}
    </FieldGroup>
  );
}
