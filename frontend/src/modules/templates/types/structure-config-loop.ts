import type {
  LockedFieldsState,
  LockedLoopItem,
} from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";

export type LoopItemEditorProps = {
  loopName: string;
  item: LockedLoopItem;
  itemPath: number[];
  lockedFields: TemplateStructure["loops"][number]["fields"];
  onValueChange: (
    loopName: string,
    itemPath: number[],
    fieldName: string,
    value: string,
  ) => void;
  onAddChild: (loopName: string, itemPath: number[]) => void;
  onRemove: (loopName: string, itemPath: number[]) => void;
};

export type LoopSectionProps = {
  loop: TemplateStructure["loops"][number];
  lockedFields: LockedFieldsState;
  onToggleLocked: (
    loopName: string,
    fieldName: string,
    locked: boolean,
  ) => void;
  onItemValueChange: (
    loopName: string,
    itemPath: number[],
    fieldName: string,
    value: string,
  ) => void;
  onAddItem: (loopName: string) => void;
  onRemoveItem: (loopName: string, itemPath: number[]) => void;
  onAddChildItem: (loopName: string, itemPath: number[]) => void;
  onToggleRichText: (
    loopName: string,
    fieldName: string,
    richText: boolean,
  ) => void;
  onEditLoop?: (loop: TemplateStructure["loops"][number]) => void;
  onReclassifyToField?: (loop: TemplateStructure["loops"][number]) => void;
  onReclassifyToStatic?: (loop: TemplateStructure["loops"][number]) => void;
  onReclassifyToRemove?: (loop: TemplateStructure["loops"][number]) => void;
  onSpotClassify?: (loop: TemplateStructure["loops"][number]) => void;
  isSpotClassifying?: boolean;
};
