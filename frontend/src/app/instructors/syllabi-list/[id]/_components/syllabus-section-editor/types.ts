import type { Control, Path, UseFormSetValue } from "react-hook-form";
import type {
  EditableLoopSection,
  SyllabusDraftFormValues,
  SyllabusLoopRow,
} from "../../types";

export type SectionControl = Control<SyllabusDraftFormValues>;

export type LoopEditorProps = {
  section: EditableLoopSection;
  control: SectionControl;
};

export type LoopRowsProps = LoopEditorProps & {
  rows: SyllabusLoopRow[];
};

export type SetSyllabusValue = UseFormSetValue<SyllabusDraftFormValues>;

export type SyllabusPath = Path<SyllabusDraftFormValues>;
