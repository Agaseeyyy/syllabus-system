import type { TemplateSemanticMapping, TemplateSemanticRole } from "@syllabus-system/shared";
import { Field, FieldDescription, FieldLabel } from "@/shared/components/ui/field";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";

export function TemplateSemanticRoleField({ mapping, label, roles, onChange }: {
  mapping: TemplateSemanticMapping;
  label: string;
  roles: readonly TemplateSemanticRole[];
  onChange: (id: string, role: TemplateSemanticRole) => void;
}) {
  const id = `semantic-role-${mapping.id}`;
  return <Field>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <Select value={mapping.role} onValueChange={role => onChange(mapping.id, role as TemplateSemanticRole)}>
      <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
      <SelectContent><SelectGroup>{roles.map(role => <SelectItem key={role} value={role}>
        {role === "generic" ? "General content" : role.replaceAll("_", " ")}
      </SelectItem>)}</SelectGroup></SelectContent>
    </Select>
    {!mapping.confirmed && <FieldDescription>Suggested mapping. Review before saving configuration.</FieldDescription>}
  </Field>;
}
