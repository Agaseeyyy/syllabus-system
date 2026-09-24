import { TemplateLibraryLoading } from "@/modules/templates/components/template-library/template-library-loading";

export default function TemplateLibraryPageLoading() {
  return (
    <TemplateLibraryLoading
      mode="use"
      useHref="/instructors/syllabi-list/create-syllabus?templateId={id}"
    />
  );
}
