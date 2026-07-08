export type TemplateClassification = {
  variables: Array<{
    name: string;
    label?: string;
    locked: boolean;
    binding?: string;
    source?: unknown;
    defaultOnly?: boolean;
    richText?: boolean;
    reason: string;
  }>;
  loops: Array<{
    name: string;
    section?: string;
    label?: string;
    binding?: string;
    minRows?: number;
    maxRows?: number;
    source?: unknown;
    rendering?: {
      rowMode?: "repeat" | "single";
      styleRowIndices?: number[];
    };
    fields: Array<{
      name: string;
      label?: string;
      cellIndex?: number;
      locked?: boolean;
      binding?: string;
      richText?: boolean;
    }>;
    defaultOnly?: boolean;
    reason: string;
  }>;
  lockedFields: Array<{
    name: string;
    value: string | Array<Record<string, unknown>>;
  }>;
  removeBlocks?: string[];
};

export type TemplateSemanticStructure = {
  sections?: Array<{
    blockId: string;
    type: "paragraph" | "table";
    text?: string;
    fullText?: string;
    fullHtml?: string;
    textClusters?: string[];
    fullRows?: string[][];
    fullRowsHtml?: string[][];
    cellPreview?: string[][];
    list?: {
      numId: string;
      level: number;
    };
    position?: number;
  }>;
  listGroups?: Array<{
    startBlockId: string;
    endBlockId: string;
    items?: Array<{
      blockId: string;
      text?: string;
      fullText?: string;
      fullHtml?: string;
    }>;
  }>;
};

export type LockedLoopItem = {
  [key: string]: string | LockedLoopItem[] | undefined;
  children?: LockedLoopItem[];
};

export type LockedFieldsState = Record<string, string | LockedLoopItem[]>;
