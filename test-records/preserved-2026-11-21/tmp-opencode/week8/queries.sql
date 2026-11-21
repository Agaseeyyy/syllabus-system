-- READ-ONLY SELECT queries used for the week-8 diagnostic.
-- DB: postgresql://postgres:postgres@127.0.0.1:5432/syllabus_catalog_prod_clone_20261103
-- Run with: PGPASSWORD=postgres psql -h 127.0.0.1 -p 5432 -U postgres -d syllabus_catalog_prod_clone_20261103 -f queries.sql

SELECT id, status, "academicYear", semester, "yearLevel", "createdAt", "updatedAt", "courseId", "templateId"
FROM syllabus WHERE id='cmwox7n08000hlasezq433nj4';

SELECT jsonb_pretty(contents->'learning_plan') FROM syllabus WHERE id='cmwox7n08000hlasezq433nj4';
SELECT jsonb_pretty("selectedProgramOutcomes") FROM syllabus WHERE id='cmwox7n08000hlasezq433nj4';
SELECT jsonb_pretty("choiceSelections") FROM syllabus WHERE id='cmwox7n08000hlasezq433nj4';
SELECT jsonb_pretty(contents) FROM syllabus WHERE id='cmwox7n08000hlasezq433nj4';

-- Proposals (generation = the APPLIED one)
SELECT id, "requestId", status, "createdAt", "updatedAt", jsonb_array_length("groups") AS n_groups
FROM syllabus_ai_update WHERE "syllabusId"='cmwox7n08000hlasezq433nj4' ORDER BY "createdAt" DESC;

SELECT jsonb_pretty("groups") FROM syllabus_ai_update WHERE id='prop_5534731df874a1feeba6cdc1';
SELECT jsonb_pretty(receipt) FROM syllabus_ai_update WHERE id='prop_5534731df874a1feeba6cdc1';

-- Course context
SELECT id, "courseCode", title FROM courses WHERE id='cmu5o0akv0004zmseg8nziufj';

-- Activity logs (empty for this draft)
SELECT id, action, note, "sectionPath", "createdAt" FROM activity_logs
WHERE "syllabusId"='cmwox7n08000hlasezq433nj4' ORDER BY "createdAt" DESC;

-- Catalog reality check: books matching week-8 topic terms
SELECT b.id, b.title, b."publishYear" AS year, b."sourceTags" AS tags,
  (b."rawData"->>'tableOfContents') ILIKE '%intellectual property%' AS toc_ip,
  (b."rawData"->>'tableOfContents') ILIKE '%ethic%' AS toc_ethics,
  (b."rawData"->>'tableOfContents') ILIKE '%privacy%' AS toc_privacy,
  (b."rawData"->>'tableOfContents') ILIKE '%professional%' AS toc_prof
FROM book b
WHERE b.title ILIKE '%ethic%'
   OR (b."rawData"->>'tableOfContents') ILIKE '%intellectual property%'
   OR (b."rawData"->>'tableOfContents') ILIKE '%ethic%'
   OR (b."rawData"->>'tableOfContents') ILIKE '%privacy%'
   OR (b."rawData"->>'tableOfContents') ILIKE '%professional%'
ORDER BY b."publishYear" DESC NULLS LAST LIMIT 25;
