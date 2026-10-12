import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import { Button } from "@/shared/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/components/ui/collapsible";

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
      <Collapsible>
        <CollapsibleTrigger asChild><Button variant="quiet">How course weights are applied</Button></CollapsibleTrigger>
        <CollapsibleContent>
        <p className="mt-2">Bracketed labels are filled automatically when a syllabus is created.</p>
        <p className="mt-2">The course’s lab hours select its LAB or non-LAB profile from Shared CCS settings. Update the percentages there when grading policy changes.</p>
      </CollapsibleContent>
      </Collapsible>
    </section>
  );
}
