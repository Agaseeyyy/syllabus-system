#!/usr/bin/env bash
# Capture DB truth for the target draft + global AI-update counts.
export PGPASSWORD=postgres
DB=syllabus_catalog_prod_clone_20261103
ID=cmwpu9vpe0001qsse6ebwghd8
q(){ psql -h 127.0.0.1 -U postgres -d "$DB" "$@"; }
echo "### DRAFT"
q -At -c "select id||'|'||status||'|'||coalesce(archived::text,'null')||'|'||\"updatedAt\"||'|'||md5(contents::text) from syllabus where id='$ID';"
echo "### DRAFT AI UPDATES (id|status|requestId|groups_count|createdAt|appliedGroupIds)"
q -At -c "select id||'|'||status||'|'||coalesce(\"requestId\",'')||'|'||jsonb_array_length(groups)||'|'||\"createdAt\"||'|'||coalesce(\"appliedGroupIds\"::text,'') from syllabus_ai_update where \"syllabusId\"='$ID' order by \"createdAt\";"
echo "### GLOBAL COUNTS"
q -At -c "select status||'='||count(*) from syllabus_ai_update group by status order by status;"
echo "### DRAFT GROUP TARGETS"
q -At -c "select u.id||' -> '||(g::jsonb->>'targetSection')||' ['||coalesce(g::jsonb->>'operation','')||']' from syllabus_ai_update u, jsonb_array_elements(u.groups) g where u.\"syllabusId\"='$ID' order by u.\"createdAt\";"
