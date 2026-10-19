import type { TemplateAlignment } from "@syllabus-system/shared";
import { Field, FieldLabel } from "@/shared/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";

export function TemplateAlignmentSelect({ label, value, onChange }: {
  label: string;
  value?: TemplateAlignment;
  onChange: (alignment: TemplateAlignment | undefined) => void;
}) {
  return <Field>
    <FieldLabel>{label} default alignment</FieldLabel>
    <Select value={value ?? "default"} onValueChange={alignment => onChange(alignment === "default" ? undefined : alignment as TemplateAlignment)}>
      <SelectTrigger aria-label={`${label} default alignment`} className="w-full"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="default">Use default</SelectItem>
        <SelectItem value="left">Left</SelectItem>
        <SelectItem value="center">Center</SelectItem>
        <SelectItem value="right">Right</SelectItem>
        <SelectItem value="justify">Justified</SelectItem>
      </SelectContent>
    </Select>
  </Field>;
}
