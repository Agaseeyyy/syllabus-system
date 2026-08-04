export type ProgramOutcome = {
  id: string;
  text: string;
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
};
