export type ImportProgress = {
  steps: string[];
  done: string[];
  current: string | null;
  total: number;
  detail?: string | null;
};

export type ImportStepTiming = {
  name: string;
  startedAt: number;
  endedAt: number | null;
  ms: number;
};

export type ImportTiming = {
  createdAt: number;
  startedAt: number | null;
  updatedAt: number;
  serverNow: number;
  steps: ImportStepTiming[];
};
