export type ImportProgress = {
  steps: string[];
  done: string[];
  current: string | null;
  total: number;
  detail?: string | null;
};
