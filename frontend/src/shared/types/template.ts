export type ProgramOutcome = {
  id: string;
  text: string;
  code?: string;
  indicators?: { id: string; code: string; text: string }[];
};

export type Template = {
  id: string;
  name: string;
  description: string | null;
  status: string;
  path: string;
  createdAt: string;
  updatedAt: string;
  modifiedBy: string;
  programOutcomes: ProgramOutcome[];
  structure?: { compiled?: boolean; analysisPending?: boolean } | null;
  readiness?: { ready: boolean; hasManagedFields: boolean; missingBindings: string[] };
};
