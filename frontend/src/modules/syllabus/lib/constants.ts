export const MESSAGES = [
  "Creating draft workspace...",
  "Applying course metadata...",
  "Preparing AI context...",
] as const;

/** Loops expanded to an exact row count in the draft editor (none by default). */
export const FIXED_LOOP_LENGTHS: Record<string, number> = {};

export const MIN_LOOP_LENGTHS: Record<string, number> = {};

/** Optional upper bound on rows per loop (draft normalize + editor). */
export const MAX_LOOP_LENGTHS: Record<string, number> = {};

export const NORMAL_ROW_TYPE = "normal";
export const CARE_WEEK_ROW_TYPE = "care_week";
export const ROW_TYPE_FIELD = "row_type";

/** The only loop fields a care-week row exposes; every other field is hidden. */
export const CARE_WEEK_FIELDS = ["duration", "course_outcomes"];
