import { ScrollArea } from "@/shared/components/ui/scroll-area";

import { SyllabusDocumentRenderer } from "@/modules/syllabus/components/approval/syllabus-document-renderer";
import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";

export function SyllabusDocumentViewer({
  syllabi,
  openSectionPaths,
  onComment,
}: {
  syllabi?: SyllabusDraft;
  openSectionPaths?: Set<string>;
  onComment?: (sectionPath: string) => void;
}) {
  if (!syllabi) return null;
  return (
    <ScrollArea className="min-h-0 flex-1 bg-muted/40">
      <SyllabusDocumentRenderer
        syllabi={syllabi}
        openSectionPaths={openSectionPaths ?? new Set<string>()}
        onComment={onComment ?? (() => {})}
      />
    </ScrollArea>
  );
}
