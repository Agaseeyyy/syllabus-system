import type { Control, Path, UseFormSetValue } from "react-hook-form";

import type { EditableLoopSection } from "./editor";
import type {
  SyllabusContents,
  SyllabusChoiceCatalog,
  SyllabusLoopRow,
} from "./syllabus";
import type { SyllabusDraftFormValues } from "./wizard";

export type SectionAiBindings = {
  pendingForSection: SyllabusContents[string] | undefined;
  existingForSection: SyllabusContents[string] | undefined;
  isGeneratingThisSection: boolean;
  sectionAiDisabled: boolean;
  sectionAiDisabledHint?: string;
  onAcceptSectionPending: () => void;
  onRejectSectionPending: () => void;
};

export type SectionControl = Control<SyllabusDraftFormValues>;

export type LoopEditorProps = {
  section: EditableLoopSection;
  control: SectionControl;
};

export type LoopRowsProps = LoopEditorProps & {
  rows: SyllabusLoopRow[];
  choiceCatalogs?: SyllabusChoiceCatalog[];
  choiceDisabled?: boolean;
};

export type SetSyllabusValue = UseFormSetValue<SyllabusDraftFormValues>;

export type SyllabusPath = Path<SyllabusDraftFormValues>;
