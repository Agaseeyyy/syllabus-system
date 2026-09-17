-- Add aiConfig defaults to existing template structures (Rev3/Rev4)
-- This migration backfills aiConfig for variables and loops.
-- locked:true or aiConfig.enabled:false = fixed (Course Info). Default: enabled = NOT locked for variables, enabled = true for loops.

-- Backfill variables: set aiConfig.enabled = (locked = false) where missing
UPDATE "template"
SET "structure" = jsonb_set(
  "structure"::jsonb,
  '{variables}',
  (
    SELECT COALESCE(jsonb_agg(
      CASE
        WHEN elem ? 'aiConfig' THEN elem
        ELSE jsonb_set(elem, '{aiConfig}', jsonb_build_object('enabled', (elem->>'locked')::boolean IS DISTINCT FROM true), true)
      END
      ORDER BY idx
    ), '[]'::jsonb)
    FROM jsonb_array_elements(COALESCE("structure"->'variables', '[]'::jsonb)) WITH ORDINALITY AS t(elem, idx)
  ),
  true
)
WHERE "structure" IS NOT NULL AND "structure" ? 'variables';

-- Backfill loops: set aiConfig.enabled = true where missing (loops are AI by default)
UPDATE "template"
SET "structure" = jsonb_set(
  "structure"::jsonb,
  '{loops}',
  (
    SELECT COALESCE(jsonb_agg(
      CASE
        WHEN elem ? 'aiConfig' THEN elem
        ELSE jsonb_set(elem, '{aiConfig}', jsonb_build_object('enabled', true), true)
      END
      ORDER BY idx
    ), '[]'::jsonb)
    FROM jsonb_array_elements(COALESCE("structure"->'loops', '[]'::jsonb)) WITH ORDINALITY AS t(elem, idx)
  ),
  true
)
WHERE "structure" IS NOT NULL AND "structure" ? 'loops';

-- Optional: ensure sections if present also have aiConfig (future-proof)
UPDATE "template"
SET "structure" = jsonb_set(
  "structure"::jsonb,
  '{sections}',
  (
    SELECT COALESCE(jsonb_agg(
      CASE
        WHEN elem ? 'aiConfig' THEN elem
        ELSE jsonb_set(elem, '{aiConfig}', jsonb_build_object('enabled', true), true)
      END
      ORDER BY idx
    ), '[]'::jsonb)
    FROM jsonb_array_elements(COALESCE("structure"->'sections', '[]'::jsonb)) WITH ORDINALITY AS t(elem, idx)
  ),
  true
)
WHERE "structure" IS NOT NULL AND "structure" ? 'sections';
