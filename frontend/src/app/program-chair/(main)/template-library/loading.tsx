import { TemplateLibraryLoading } from "@/modules/templates/components/template-library/template-library-loading";

export default function TemplateLibraryPageLoading() {
  return (
    <TemplateLibraryLoading
      mode="manage"
      useHref="/program-chair/syllabi-list/create-syllabus?templateId={id}"
    />
  );
}
