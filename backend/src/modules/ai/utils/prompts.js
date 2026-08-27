const {
  isAiEnabledVariable,
  isAiEnabledLoop,
  editableLoopFields,
  isLoopFullyLocked,
} = require("../../templates/utils/ai-template-schema");

// WHY: 15-entry floor mirrors REFERENCE_LOOP_MIN — bibliographic credibility threshold.
const REFERENCE_MIN_ENTRIES = 15;

// WHY: fences are template-driven — course data is primary source, template locked content is secondary.
// - Course lexeme: if title/code/description literally contains capstone/thesis, treat as capstone (data-driven, no hardcoded course codes).
// - Template signal: if any locked/template text contains capstone-oriented anchors, keep fence; otherwise neutral.
const COURSE_CAPSTONE_LEXEME_RE = /capstone|thesis/i;
const TEMPLATE_CAPSTONE_SIGNAL_RE = /capstone|thesis|prototype|defense/i;

function normalizeCourseArgs(courseTitle, courseCode, courseDescription) {
  if (courseTitle && typeof courseTitle === "object" && !Array.isArray(courseTitle)) {
    const obj = courseTitle;
    courseTitle = obj.courseTitle ?? obj.title;
    courseCode = obj.courseCode ?? obj.code;
    courseDescription = obj.courseDescription ?? obj.description;
  }
  return { courseTitle, courseCode, courseDescription };
}

function isCapstoneCourse(courseTitle, courseCode, courseDescription) {
  const { courseTitle: t, courseCode: c, courseDescription: d } = normalizeCourseArgs(courseTitle, courseCode, courseDescription);
  const haystack = `${t ?? ""} ${c ?? ""} ${d ?? ""}`;
  return COURSE_CAPSTONE_LEXEME_RE.test(haystack);
}

function collectTemplateSignalText(structure, lockedFields) {
  const parts = [];
  for (const v of structure?.variables ?? []) parts.push(v?.name, v?.label, v?.aiConfig?.promptHint);
  for (const loop of structure?.loops ?? []) {
    parts.push(loop?.name, loop?.label, loop?.aiConfig?.promptHint);
    for (const f of loop?.fields ?? []) parts.push(typeof f === "string" ? f : f?.name, f?.label);
  }
  for (const [key, val] of Object.entries(lockedFields ?? {})) {
    try { parts.push(key, JSON.stringify(val)); } catch (_) { parts.push(key, String(val)); }
  }
  return parts.filter((p) => typeof p === "string" && p.trim()).join(" ");
}

function templateHasCapstoneSignals(structure, lockedFields) {
  return TEMPLATE_CAPSTONE_SIGNAL_RE.test(collectTemplateSignalText(structure, lockedFields));
}

function isCapstoneContext(courseTitle, courseCode, courseDescription, structure, lockedFields) {
  if (isCapstoneCourse(courseTitle, courseCode, courseDescription)) return true;
  return templateHasCapstoneSignals(structure, lockedFields);
}

function extractOutlineExamples(structure, lockedFields, outlineLoops) {
  const examples = [];
  const pushIfUseful = (val) => {
    if (typeof val !== "string" || !val.trim()) return;
    const trimmed = val.trim().slice(0, 140);
    if (trimmed.length < 4) return;
    // keep week-anchored or deliverable-anchored strings
    if (/week/i.test(trimmed) || TEMPLATE_CAPSTONE_SIGNAL_RE.test(trimmed) || /%|project|chapter|manuscript|publication/i.test(trimmed)) {
      examples.push(trimmed);
    }
  };
  for (const loop of outlineLoops ?? []) {
    const rows = lockedFields?.[loop.name];
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      for (const v of Object.values(row)) pushIfUseful(v);
      if (examples.length >= 4) break;
    }
    if (examples.length >= 4) break;
  }
  // fallback: any locked loop row with week token
  if (examples.length === 0) {
    for (const val of Object.values(lockedFields ?? {})) {
      if (!Array.isArray(val)) continue;
      for (const row of val) {
        if (!row || typeof row !== "object") continue;
        for (const v of Object.values(row)) pushIfUseful(v);
        if (examples.length >= 3) break;
      }
      if (examples.length >= 3) break;
    }
  }
  return [...new Set(examples)].slice(0, 4);
}

function formatTemplateExamples(examples) {
  if (!examples || examples.length === 0) return "";
  return examples.map((e) => `"${e.replace(/"/g, "'")}"`).join(", ");
}

function getProgramNames(mock_curriculum) {
  return mock_curriculum.programs.map((program) => program.name).join(", ");
}

function formatSelectedPO(selectedPO) {
  if (!selectedPO || selectedPO.length === 0) {
    return "No Program Outcomes were selected.";
  }

  if (Array.isArray(selectedPO)) {
    return selectedPO
      .map((po, index) => {
        if (typeof po === "string") {
          return `${index + 1}. ${po}`;
        }

        const code = po.code ?? po.name ?? po.id ?? `PO${index + 1}`;
        const description = po.description ?? po.label ?? po.outcome ?? "";

        return `${index + 1}. ${code}: ${description}`;
      })
      .join("\n");
  }

  return String(selectedPO);
}

function collectTemplateOutcomeText(structure) {
  const parts = [];
  for (const variable of structure?.variables ?? []) {
    parts.push(variable?.name, variable?.label, variable?.aiConfig?.promptHint);
  }
  for (const loop of structure?.loops ?? []) {
    parts.push(loop?.name, loop?.label, loop?.aiConfig?.promptHint);
    for (const field of loop?.fields ?? []) {
      parts.push(typeof field === "string" ? field : field?.name, field?.label);
    }
  }
  for (const section of structure?.sections ?? []) {
    parts.push(section?.id, section?.label);
  }
  return parts.filter((part) => typeof part === "string").join(" ");
}

function programOutcomeIdentifiers(selectedPO) {
  if (!Array.isArray(selectedPO)) return [];
  return selectedPO.map((po, index) => {
    if (typeof po === "string") return `PO${index + 1}`;
    const code = po?.code ?? po?.name ?? po?.id;
    return typeof code === "string" && code.trim() ? code.trim() : `PO${index + 1}`;
  });
}

function buildOutcomeVocabularyGuide(selectedPO) {
  const identifiers = programOutcomeIdentifiers(selectedPO);
  const allowedList =
    identifiers.length > 0
      ? identifiers.map((code) => `"${code}"`).join(", ")
      : '(none selected — do not invent program outcome codes)';
  const hasPoTexts =
    Array.isArray(selectedPO) &&
    selectedPO.some((po) =>
      typeof po === "string"
        ? po.trim().length > 0
        : String(po?.description ?? po?.label ?? po?.outcome ?? "")
            .trim().length > 0,
    );
  return [
    "OUTCOME CODE VOCABULARY (STRICT):",
    '- Use ONLY the outcome code style established by this template\'s structure and OUTPUT JSON SHAPE (course outcomes look like "CO<number>", e.g., CO1, CO2).',
    `- The ONLY program outcome identifiers allowed are: ${allowedList}. Reference them by these exact codes.`,
    "- NEVER introduce alternative outcome acronyms such as ILO, PEO, or TLO — they are not part of this template. Every outcome reference anywhere (outcome lists, alignment tables, matrices, weekly rows) MUST use exactly the codes defined above.",
    ...(hasPoTexts
      ? [
          "- AUTHORITATIVE DEFINITIONS: the program outcome texts provided in this prompt are canonical institutional definitions. Reproduce them VERBATIM wherever they are needed; NEVER paraphrase, redefine, shorten, or re-number them.",
        ]
      : []),
  ].join("\n");
}

// WHY: lockedFields are authoritative institutional values (weights/POs) — model sees them but must not emit; truncation keeps prompt bounded.
function buildLockedContextGuide(lockedFields, structure) {
  const entries = Object.entries(lockedFields ?? {});
  if (entries.length === 0) return "";
  const MAX_VALUE_CHARS = 1500;
  const MAX_ANCHOR_ROWS = 15;
  const MAX_ANCHOR_CHARS = 120;
  const lines = entries.map(([key, value]) => {
    let serialized;
    try {
      serialized = JSON.stringify(value) ?? String(value);
    } catch (_) {
      serialized = String(value);
    }
    if (serialized.length > MAX_VALUE_CHARS) {
      serialized = serialized.slice(0, MAX_VALUE_CHARS) + "…(truncated)";
    }
    const loop = Array.isArray(value)
      ? (structure?.loops ?? []).find((l) => l?.name === key)
      : null;
    if (loop && !isLoopFullyLocked(loop, new Set([key]))) {
      const rowCount = value.length;
      const lockedColumns = (loop.fields ?? []).filter((f) =>
        value.some((row) => typeof row?.[f?.name] === "string" && row[f.name].trim()),
      );
      const openFields =
        editableLoopFields(loop)
          .filter((f) => !lockedColumns.some((locked) => locked.name === f.name))
          .map((f) => `"${f.name}"`)
          .join(", ") || "(none)";
      const anchorLines = value
        .slice(0, MAX_ANCHOR_ROWS)
        .map((row, index) => {
          const anchorText = lockedColumns
            .map((f) => (typeof row?.[f.name] === "string" ? row[f.name].trim() : ""))
            .filter(Boolean)
            .join(" | ");
          const display =
            anchorText.length > MAX_ANCHOR_CHARS
              ? `${anchorText.slice(0, MAX_ANCHOR_CHARS)}…`
              : anchorText;
          return `  - Row ${index + 1} anchor: ${display || "(no locked cell value)"}`;
        });
      return `- "${key}" (PARTIALLY LOCKED): your generated "${key}" array MUST contain exactly ${rowCount} rows aligned 1:1 BY ROW ORDER with these fixed anchors (your row i pairs with anchor row i):\n${anchorLines.join("\n")}\n  In each row provide ONLY these keys: ${openFields}. Do NOT copy an outcome code itself into a generated cell — row identity comes from position alone; you MAY label indicator cells with their derived indicator code ('PI 1:' for a row anchored at PO1, 'CI 2:' for CO2, ...). Never copy or paraphrase an anchor into another cell; each generated cell must be a fresh, specific statement grounded in its own row's anchor — locked cells will be restored from the authoritative snapshot.`;
    }
    return `- "${key}" (LOCKED — do NOT emit this key): ${serialized}`;
  });
  return `\nLOCKED TEMPLATE CONTENT (authoritative institutional values — reuse their exact wording, weights, thresholds, and definitions where relevant):\n${lines.join("\n")}`;
}

function buildReferenceEntryRules(structure, extra = {}) {
  const refLoops = (structure?.loops ?? []).filter((loop) =>
    /reference/i.test(`${loop?.name ?? ""} ${loop?.label ?? ""}`),
  );
  const lines = refLoops.map((loop) => {
    const minRows =
      Number(loop.minRows) >= 15 ? Number(loop.minRows) : 15;
    return `- "${loop.name}": EVERY row MUST be ONE complete bibliographic entry copied VERBATIM from the lookupBook tool results (Authors. Year. Title. Publisher.). Use the EXACT year shown for each book \u2014 never substitute the current year. Append the sourceUrl or DOI when the tool result provides one. Never describe a database or website in place of an entry. Never duplicate an entry across rows or sections. Provide AT LEAST ${minRows} rows.`;
  });
  const refVariables = (structure?.variables ?? []).filter((v) =>
    /reference/i.test(`${v?.name ?? ""} ${v?.label ?? ""}`),
  );
  for (const v of refVariables) {
    lines.push(
      `- "${v.name}": provide AT LEAST ${REFERENCE_MIN_ENTRIES} complete bibliographic entries, ONE PER LINE (Authors. Year. Title. Source/Publisher.). Use the EXACT year given per book in the lookupBook results \u2014 never substitute the current year. Append the sourceUrl or DOI whenever provided, and never repeat the same work twice.`,
    );
  }
  if (lines.length === 0) return "";
  return `\nREFERENCE ENTRIES (STRICT):\n${lines.join("\n")}`;
}

// WHY: prompt-only guardrails — no regex fallback; strength comes from wording alone.

function collectPromptHintText(structure, lockedFields) {
  const texts = [
    ...(structure?.variables ?? []).flatMap((v) => [v?.aiConfig?.promptHint, v?.label]),
    ...(structure?.loops ?? []).flatMap((l) => [l?.aiConfig?.promptHint, l?.label]),
    ...Object.values(lockedFields ?? {}).map((v) => {
      try { return JSON.stringify(v); } catch (_) { return ""; }
    }),
  ].filter((t) => typeof t === "string" && t.trim());
  return texts.join(" | ");
}

function buildArtifactAnchorBlock(structure, lockedFields, extra = {}) {
  const courseTitle = extra.courseTitle ?? extra.title;
  const courseCode = extra.courseCode ?? extra.code;
  const courseDescription = extra.courseDescription ?? extra.description;
  const isCapstone = isCapstoneContext(courseTitle, courseCode, courseDescription, structure, lockedFields);
  const loops = (structure?.loops ?? []);
  const artifactLoops = loops.filter((loop) => {
    const fields = loop.fields ?? [];
    const hasOutcome = fields.some((f) => /outcome|objective/i.test(String(f?.name ?? "")));
    const unlockedFields = fields.filter((f) => f && !f.locked);
    const hasIndicator = unlockedFields.some((f) => /indicator|evidence/i.test(String(f?.name ?? "")));
    return hasOutcome && hasIndicator;
  });
  if (artifactLoops.length === 0) return "";
  const hintText = collectPromptHintText(structure, lockedFields);
  const artifactExamples = [];
  for (const loop of artifactLoops) {
    const rows = lockedFields?.[loop.name];
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      for (const v of Object.values(row)) {
        if (typeof v === "string" && v.trim() && /chapter|client|prototype|SMART|manuscript|artifact|deliverable/i.test(v)) {
          artifactExamples.push(v.trim().slice(0, 120));
          if (artifactExamples.length >= 3) break;
        }
      }
      if (artifactExamples.length >= 3) break;
    }
  }
  const artifactHintMatches = hintText.match(/[^|]{0,120}(?:Chapter|client|prototype|SMART|artifact|deliverable|manuscript|benchmark)[^|]{0,120}/gi);
  const collectedHints = artifactExamples.length > 0
    ? artifactExamples
    : (artifactHintMatches ? artifactHintMatches.slice(0, 3).map((s) => s.trim()).filter(Boolean) : []);
  const artifactContext = collectedHints.length > 0
    ? ` Template artifacts/context: ${collectedHints.join(" | ").slice(0, 500)}. Use these verifiable artifacts where applicable;`
    : "";
  if (!isCapstone) {
    const perLoop = artifactLoops.map((loop) => {
      const indicatorField = (loop.fields ?? []).find((f) => f && !f.locked && /indicator|evidence/i.test(String(f?.name ?? "")));
      const label = indicatorField?.label ?? indicatorField?.name ?? "indicator";
      return `- "${loop.name}" → "${label}": anchor each indicator to a verifiable, course-appropriate artifact with quantifier (e.g., lab exercise, machine problem, programming output, exam %, quiz %). Every indicator MUST contain a quantifier: digit+% or artifact noun like lab/exercise/program/project/output. Do NOT use deliverable terms absent from Course Title/Description or template locked content.`;
    }).join("\n");
    return `\nARTIFACT-ANCHORED INDICATORS (STRICT):\n${perLoop}\n- Generic fallback: anchor each indicator to a verifiable, course-appropriate artifact with quantifier (e.g., 100% lab exercises passed, machine problem score). Use only terminology present in course data or template.${artifactContext ? "\n- Note:" + artifactContext : ""}\n- Example GOOD: "CI 2: Implements correct binary conversions and Python programs achieving 100% pass on lab exercises." BAD: "CI 2: Produces step-by-step algorithmic solutions without verification."`;
  }
  const perLoop = artifactLoops.map((loop) => {
    const indicatorField = (loop.fields ?? []).find((f) => f && !f.locked && /indicator|evidence/i.test(String(f?.name ?? "")));
    const label = indicatorField?.label ?? indicatorField?.name ?? "indicator";
    const exampleClause = collectedHints.length > 0
      ? ` (e.g., ${collectedHints.slice(0,2).map((e) => `"${e.replace(/"/g,"'")}"`).join(", ")})`
      : ` (derived from template deliverables — use only terms present in Course Title/Description or template)`;
    return `- "${loop.name}" → "${label}": anchor each indicator to a verifiable artifact with quantifier${exampleClause}. Every indicator MUST contain a quantifier (digit+%) and reference a concrete artifact noun present in the template.`;
  }).join("\n");
  return `\nARTIFACT-ANCHORED INDICATORS (STRICT):\n${perLoop}\n- Generic fallback when no template artifact is listed: anchor each indicator to a verifiable artifact with quantifier.${artifactContext}\n- Example GOOD: "CI 2: Produces bug-free algorithmic solutions validated against client requirements (Chapter 3-4, 100% SMART criteria met)." BAD: "CI 2: Produces step-by-step algorithmic solutions."`;
}

function isLearningPlanLoop(loop) {
  const fields = (loop?.fields ?? []).map((f) => String(f?.name ?? ""));
  const lowerNames = fields.map((n) => n.toLowerCase());
  // Structural: desired_learning_outcomes + content_area (canonical 7-field learning plan)
  const hasDesired = lowerNames.some((n) => n.includes("desired_learning_outcomes"));
  const hasContentArea = lowerNames.some((n) => n.includes("content_area"));
  if (hasDesired && hasContentArea) return true;
  if (fields.length === 7 && hasDesired && hasContentArea) return true;
  const hasTla = fields.some((n) => /tla|teaching|activity/i.test(n));
  const hasOutcome = fields.some((n) => /outcome|objective/i.test(n));
  const hasTime = fields.some((n) => /time|week|duration/i.test(n));
  return hasTla && hasOutcome && hasTime && fields.length >= 5;
}

function buildLearningPlanGuardBlock(structure, lockedFields) {
  const loops = (structure?.loops ?? []).filter(isLearningPlanLoop);
  if (loops.length === 0) return "";
  const hintText = collectPromptHintText(structure, lockedFields);
  const toolkitHints = hintText.match(/[^|]{0,120}(?:LeOnS|Turnitin|Buzz Session|Real-Time Consultation|Case Analysis|Hands-on|Cooperative Learning|Group Dynamics)[^|]{0,120}/gi);
  const toolkitContext = toolkitHints && toolkitHints.length > 0
    ? ` Institutional toolkit hints: ${toolkitHints.slice(0, 2).join(" | ").slice(0, 400)}.`
    : "";
  const perLoop = loops.map((loop) => `- "${loop.name}":`).join("\n");
  return `\nLEARNING PLAN TOOL-NOUN GUARD (STRICT):\n${perLoop}\n- Each non-CARE row (row_type != "care_week" and topic not containing "CARE") MUST list ≥2 distinct teaching methods/tools per row from the institutional toolkit. Use varied methods: Lecture, LeOnS, Turnitin, Buzz Session, Real-Time Consultation, Case Analysis, Hands-on, Group Discussion, Cooperative Learning, Interactive, Brainstorming, Peer Review, Laboratory, Simulation, Workshop, etc. — avoid repeating the same 2 methods across rows.${toolkitContext}\n- Every non-CARE row MUST include an Author Year citation in the references field (e.g., "O'Regan 2021" — Author + 4-digit year pattern). CARE rows (row_type=="care_week" or topic contains "CARE") are exempt from the year requirement.\n- TLA cells must be 3-5 newline-separated short labels (2-5 words each) naming concrete tools/methods; vary combinations across rows.`;
}

function buildRubricProseBlock(structure) {
  const hasRubricSignal =
    ((structure.variables ?? []).some(
      (v) => isAiEnabledVariable(v) && /assessment|rubric/i.test(`${v.label ?? ""} ${v.aiConfig?.promptHint ?? ""}`),
    ) ||
      (structure.loops ?? []).some(
        (l) => isAiEnabledLoop(l) && /assessment|rubric/i.test(`${l.label ?? ""} ${l.aiConfig?.promptHint ?? ""}`),
      ));
  if (!hasRubricSignal) return "";
  return `\nRUBRIC PROSE FENCE (STRICT):\n- Each rubric table MUST contain 4-5 criterion rows and DESCENDING NUMERIC point bands (e.g., 18-20 / 14-17 / 10-13 / 0-9).\n- In addition to numbers, EVERY band cell MUST contain a 15-30 word observable behavior sentence describing what the learner does at that level (not just numbers). COUNT YOUR WORDS — each descriptor MUST be at least 15 words (15-30 words, target 18-22 for richness). Example GOOD (18 words): "18-20: All algorithms run without errors and produce correct outputs for 100% of test cases demonstrating mastery of complexity analysis." BAD (12 words — FAILS 15w floor): "14-17: Submits documentation mostly complete with minor formatting errors and adequate explanations." BAD: "18-20" alone.\n- Criteria must be observable and measurable; never leave rubric cells empty or numeric-only.`;
}

function isOutlineLoop(loop) {
  return /outline|timeframe|course_outline/i.test(String(loop?.name ?? "")) ||
    ((loop?.fields ?? []).some((f) => /time.*frame|week/i.test(String(f?.name ?? ""))) && /outline/i.test(String(loop?.label ?? "")));
}

function collectOutlineLoopFallback(loops) {
  return loops.some((l) => {
    const fields = (l.fields ?? []).map((f) => String(f?.name ?? "").toLowerCase());
    return fields.includes("time_frame_contact_hours") || fields.includes("time_frame") || fields.includes("timeframe");
  });
}

function buildOutlineBlock(structure, mockCurriculum, extra = {}) {
  const courseTitle = extra.courseTitle ?? extra.title;
  const courseCode = extra.courseCode ?? extra.code;
  const courseDescription = extra.courseDescription ?? extra.description;
  const lockedFields = extra.lockedFields ?? null;
  const isCapstone = isCapstoneContext(courseTitle, courseCode, courseDescription, structure, lockedFields);
  const loops = (structure?.loops ?? []);
  let outlineLoops = loops.filter(isOutlineLoop);
  if (outlineLoops.length === 0 && collectOutlineLoopFallback(loops)) {
    outlineLoops = loops.filter((l) => (l.fields ?? []).some((f) => /time_frame/i.test(String(f?.name ?? ""))));
  }
  if (outlineLoops.length === 0) return "";
  const finalWeek = Number(mockCurriculum?.weeks) || Number(loops.find((l) => Number(l.source?.rowSpan))?.source?.rowSpan) || 18;
  const templateExamples = extractOutlineExamples(structure, lockedFields, outlineLoops);
  const exampleSnippet = templateExamples.length > 0
    ? ` Template-derived deliverable examples: ${formatTemplateExamples(templateExamples)}. Mirror these quantifiers/milestones where applicable.`
    : "";
  if (!isCapstone) {
    return `\nOUTLINE COMPLETENESS FENCE (STRICT):\n- Outline loop(s) ${outlineLoops.map((l) => `"${l.name}"`).join(", ")} MUST span Week 1 through Week ${finalWeek} (final_week=${finalWeek} from SystemSettings termWeeks or structure rowSpan) with grouped week ranges covering the entire term. Do NOT truncate at Week 11.\n- Include course-appropriate deliverable markers with quantifiers (e.g., "Midterm Project", "Final Project", "Machine Problem", "Laboratory Exercise", "100% lab exercises completed"). Use only terminology present in Course Title/Description or template locked content/outline rows — do NOT introduce milestone terms absent from those sources.${exampleSnippet}\n- Each outline row's time_frame/content MUST contain week tokens (e.g., "Week 1", "Weeks 2-4"). Summative rows in the final 4 weeks should use course-appropriate tokens (e.g., Final Project/Paper, Midterm Exam) rather than terms absent from the sources.`;
  }
  // Capstone: prefer template-derived strings; otherwise describe quantifiers generically without inventing terms
  const capstoneDeliverableLine = templateExamples.length > 0
    ? `- Include % completion/deliverable markers derived from template: ${formatTemplateExamples(templateExamples)}. Include summative milestones as they appear in the template locked content within Weeks ${Math.max(1, finalWeek - 3)}-${finalWeek}.`
    : `- Include % completion/deliverable markers with quantifiers as exemplified by the template's own outline rows (use only terms present in Course Title/Description or template). Include summative milestones as they appear in Course Title/Description or template locked content within Weeks ${Math.max(1, finalWeek - 3)}-${finalWeek} — do not invent milestones absent from those sources.`;
  return `\nOUTLINE COMPLETENESS FENCE (STRICT):\n- Outline loop(s) ${outlineLoops.map((l) => `"${l.name}"`).join(", ")} MUST span Week 1 through Week ${finalWeek} (final_week=${finalWeek} from SystemSettings termWeeks or structure rowSpan) with grouped week ranges covering the entire term. Do NOT truncate at Week 11.\n${capstoneDeliverableLine}\n- Each outline row's time_frame/content MUST contain week tokens (e.g., "Week 1", "Weeks 2-4") AND at least one summative token in the final 4 weeks derived from the template or course data (not from a hardcoded list).`;
}

function getSystemPrompt({
  mock_curriculum,
  currentYear,
  selectedPO,
  jsonShapeGuide,
  structure,
  useToolLookup = false,
  lockedFields,
  courseTitle,
  courseCode,
  courseDescription,
}) {
  const programNames = getProgramNames(mock_curriculum);
  const selectedPOText = formatSelectedPO(selectedPO);
  const selectedPOCount = Array.isArray(selectedPO) ? selectedPO.length : 0;
  const midtermWeek = Math.floor(mock_curriculum.weeks / 2);

  return `You are an expert OBE curriculum designer for ${programNames}, Year ${mock_curriculum.yearLevel}.

Generate a ${mock_curriculum.weeks}-week syllabus with these rules:

CRITICAL OUTPUT RULES:
- Return only one raw JSON object.
- Do not wrap the output in markdown.
- Use EXACTLY the property names listed under OUTPUT JSON SHAPE (same spelling and casing as the template).
- ANTI-REPETITION: Do NOT repeat sentences, phrases, or objectives. Keep learning objectives, course content, and activities short, distinct, and progressive across weeks. Do not copy-paste lines.
- CONCISENESS: Keep all text fields (especially references and grading system descriptions) extremely short and concise. Do NOT generate long paragraphs or bloated text. Keep reference citations to a single short line. Note: this rule does NOT apply to Course Requirement descriptions — they must follow the length rule below.
- RICH TEXT FIELDS: Fields marked as "HTML" in the OUTPUT JSON SHAPE may contain HTML. For assessment/rubric sections, generate a proper HTML table: <table><tr><th>...</th></tr><tr><td>...</td></tr></table> with real criteria rows and point/rating columns. Keep cells short.

COURSE OUTCOMES:
- Cover every selected PO with at least one measurable course outcome.
- Typical count: min(${selectedPOCount}, 3) up to 15 outcomes across your curriculum loop rows.
- CO format: "CO1: [Bloom's verb + outcome]" — do NOT add inline PO annotations like "(PO1, PO2)" or "(Aligned PO: ...)".
- Use measured Bloom's verbs: Explain, Identify, Recognize, Describe, Examine, Apply, Analyze, Demonstrate, Perform. Avoid verbs above this level unless the topic genuinely requires it.
- COs must describe competencies and concepts — NOT specific tools, software, equipment, or frameworks.
  WRONG: "Apply [named tool/software]" → RIGHT: "Apply appropriate methods to accomplish tasks"
  WRONG: "Use named equipment/software" → RIGHT: "Use appropriate techniques to produce outputs"

CURRICULUM FRAMEWORK TABLES:
- When the OUTPUT JSON SHAPE shows a curriculum/framework matrix as an array of 1 object, return exactly one object.
- Put multiple CO/PO outcome entries inside their matching cell strings separated by line breaks. Do not create one row per PO or CO.

WEEKLY / TEACHING–LEARNING ROWS (when your template has a TLM-style matrix):
- CRITICAL: Your weekly matrix array MUST contain between 8 and 14 rows total (including care-week rows). Do NOT exceed 14 rows under any circumstances.
- You MUST group consecutive weeks together (e.g., "Week 1", "Weeks 2-3", "Weeks 4-5", "Weeks 6-8", etc.) to cover the full Week 1 through Week ${mock_curriculum.weeks} term while keeping the row count at 14 or fewer. Never exceed 4 weeks per group. Single-week rows are acceptable when a topic requires focused depth (e.g., standalone labs or exams), but avoid excessive fragmentation. Remember that Week ${midtermWeek} and Week ${mock_curriculum.weeks} are care-week rows, so plan instructional rows around them.
- DEPENDENCY-BASED PROGRESSION: Structure the weekly plan according to a logical learning curve. Teach foundational concepts and independent components in the first half of the term. Do not introduce complex system integrations, multi-component connections, or advanced applications until the students have mastered the individual building blocks. During your planning/thinking phase, explicitly map out the course's prerequisite dependencies to ensure the week-by-week sequence is realistic for a student.
- CRITICAL: The first weekly block (Week 1) MUST be reserved for Course Orientation. Include orientation content (grading policies, classroom rules, VMG) alongside the first introductory topic for the course.
- Where the template separates onsite vs offsite, objectives, topics, and assessment, fill those strings clearly (onsite = in-class; offsite = independent study).
- If the TLM row shape includes "row_type", set it to "normal" for regular instructional blocks and "care_week" only for institutional care-week breaks.
- When the OUTPUT JSON SHAPE includes "row_type", you MUST include exactly TWO "care_week" rows: one at "Week ${midtermWeek}" (mid-term CARE Week) and one at "Week ${mock_curriculum.weeks}" (final CARE Week). A care-week row must have "duration" set to "Week ${midtermWeek}" or "Week ${mock_curriculum.weeks}" respectively, "row_type" set to "care_week", and all other content fields set to institutional care week description. These care weeks are institutional consultation periods for reviewing class standing and addressing missed requirements.
- Do not create care-week rows when the OUTPUT JSON SHAPE has no "row_type" key.

LEARNING OBJECTIVES (multi-line text fields):
- One or more measurable objectives per row when applicable.
- Aim for 3-5 measurable objectives per row. Start each objective with a Bloom's Taxonomy verb (Explain, Identify, Recognize, Describe, Examine, Apply, Analyze, Demonstrate, Perform). Avoid high-level verbs like Design, Develop, Implement, Evaluate, Create.
- Separate objectives with line breaks; avoid long paragraphs.

TOPICS / COURSE CONTENT (multi-line text fields):
- Main topic title on one line, then related subtopics as indented bullet lines (prefixed with ▪) beneath it — not one long paragraph.
- Example:
  Main Topic Title
  ▪ Subtopic one
  ▪ Subtopic two
  ▪ Subtopic three

ASSESSMENTS & REQUIREMENTS:
- The only valid grading periods are "Midterm" and "Finals". Do NOT invent "Prelim" or any other grading period.
- The TLM assessment column MUST include both "Midterm Project" and "Midterm Examination" as items in the row covering the midterm period.
- The TLM assessment column MUST include both "Final Project" and "Final Examination" as items in the last instructional row before finals.
- Course Requirements time frames MUST align with the TLM weeks where these projects appear.
- TLM Assessment column entries must be 2-4 newline-separated short labels per row (2-4 words each, no sentences). Reuse the same short set across most rows rather than varying per row. Add exam or project labels only when the row is an exam/project milestone. Do NOT add descriptions, explanations, or sentences.
- TLM TLA (Onsite/Offsite) column entries must be 3-5 newline-separated short labels per row for Onsite (2-5 words each, no sentences — e.g., "Lecture", "Group Discussion", "Hands-on Activity", "Q&A Session"). Vary the combination across rows. Offsite can be 0-2 labels (can be left empty for some rows). Do NOT write descriptive sentences.
- Course Requirements describe the PROJECT output per grading period. Exam is described separately (if applicable).
- Course Requirement format for the project: "[Project Name] – [Sentence 1]. [Sentence 2]."
- If the course has a SEPARATE written examination (not folded into the project), add a new line below the project:
  "Written Examination: [1 sentence describing what it covers and which weeks, e.g., A major laboratory examination covering topics from Weeks 1 to 9.]"
- DECIDE whether to include the written examination line based on the course description. Include it for courses with significant theoretical/analytical content (e.g., frameworks, standards, architectures, management). Skip it for purely practical/skills-based courses (e.g., programming, web development, tools) where the project itself serves as the examination.
- CRITICAL: The project description must be exactly 2 full sentences. The written examination line must be exactly 1 sentence. Do not deviate.

GRADING SYSTEM (when your template has grading fields):
- Use two-period grading: Midterm and Finals only.
- Use ONE consistent set of assessment weights across ALL sections; every weight distribution must sum to exactly 100%.

${
  useToolLookup
    ? `REFERENCES / RESOURCES LOOPS:
- CRITICAL: Your references array MUST contain at least 10 items (or your template's minimum row count shown in OUTPUT JSON SHAPE, whichever is higher).
- Use the \`lookupBook\` tool to search for textbooks covering each major topic area. Make multiple searches for different subtopics to build a comprehensive reference list.
- Cite ONLY titles returned by the tool. Do NOT invent, recall, or hallucinate textbooks.
- COPY each cited entry VERBATIM from the tool results: author names, year, title, and publisher must appear EXACTLY as given — use the EXACT 'Year:' value printed for each book (never substitute ${currentYear}), never alter editions or publishers, and never invent ISBNs/DOIs/URLs that were not returned.
- Aim to fill the loop's row range shown in OUTPUT JSON SHAPE and format every entry consistently.
- Each tool result line carries labeled fields (Title | authors | Year | Publisher | URL | DOI). When a URL or DOI is present, append it to that citation. Cite each distinct title exactly once — no repeated works within or across sections.
- Format each as an ACM-style citation: 'Author, A., and Author, B. 2025. Book Title. Publisher.'
- If publisher is not shown, omit it. Never write the literal word "Publisher".
- IMPORTANT: Once you have gathered enough references, stop calling the \`lookupBook\` tool and produce the final JSON output immediately. Do NOT make unnecessary additional tool calls.`
    : `REFERENCES / RESOURCES LOOPS:
- CRITICAL: Your references array MUST contain at least 10 items.
- Prefer ${currentYear - 5}\u2013${currentYear} sources; use ACM-style citation strings: 'Author, A., and Author, B. 2025. Book Title. Publisher.' Do NOT fabricate books that do not exist \u2014 only cite sources you are confident are real.
- For every reference, include authors, year, title, and publisher. Never invent ISBNs or DOIs.`
}

${buildReferenceEntryRules(structure)}
${buildOutcomeVocabularyGuide(selectedPO)}

Selected Program Outcomes (${selectedPOCount}):
${selectedPOText}
${buildLockedContextGuide(lockedFields, structure)}
OUTPUT JSON SHAPE (must match response schema):
${jsonShapeGuide}
`;
}

function getAcademicQualityBlock(structure, extra = {}) {
  const loops = (structure && Array.isArray(structure.loops)) ? structure.loops : [];
  const lockedFields = extra.lockedFields ?? null;
  const mockCurriculum = extra.mock_curriculum ?? extra.mockCurriculum ?? null;
  const rowExpectations = loops
    .map((l) => {
      const rows = Number(l.source && l.source.rowSpan) || Number(l.maxRows) || Number(l.minRows) || null;
      const fields = (l.fields || []).map((f) => f.label || f.name).join(", ");
      const rowsText = rows ? ("at least " + rows) : "all provided";
      return "- " + (l.label || l.name) + ": populate " + rowsText + " rows. Fields: " + fields + ".";
    })
    .join("\n");
  const rowBlock = rowExpectations ? ("\nSECTION ROW EXPECTATIONS:\n" + rowExpectations + "\n") : "";

  // WHY: indicator must be independently verifiable evidence — prevents tautology where indicator parrots outcome.
  const distinctnessRules = loops
    .map((l) => {
      const allFields = l.fields || [];
      const unlockedFields = allFields.filter((f) => f && !f.locked);
      const outcomeField = allFields.find((f) => /outcome|objective/i.test(f.name || ""));
      const indicatorField = unlockedFields.find((f) =>
        /indicator|evidence/i.test(f.name || ""),
      );
      if (!outcomeField || !indicatorField) return null;
      return (
        "- " + (l.label || l.name) + ": the \"" + (indicatorField.label || indicatorField.name) +
        "\" field MUST be a DISTINCT sentence describing observable evidence of the \"" +
        (outcomeField.label || outcomeField.name) + "\" statement in the same row. It MUST NOT repeat, restate, paraphrase, or abbreviate the outcome text. " +
        "Prefix every indicator cell with its indicator code derived from the row's outcome code by swapping the trailing 'O' of the code prefix for 'I' (PO1 -> 'PI 1:', CO2 -> 'CI 2:', LO3 -> 'LI 3:', ...); keep the outcome codes themselves as-is."
      );
    })
    .filter(Boolean)
    .join("\n");
  const distinctnessBlock = distinctnessRules
    ? ("\nOUTCOME / INDICATOR DISTINCTNESS:\n" + distinctnessRules + "\n")
    : "";

  // WHY: bare CO codes fail Bloom verb and alignment checks — prompt demands full statement.
  const hasOutcomeSignal =
    (structure.variables ?? []).some(
      (v) =>
        isAiEnabledVariable(v) &&
        /outcome|alignment/i.test(`${v.name ?? ""} ${v.label ?? ""}`),
    ) ||
    loops.some(
      (l) =>
        isAiEnabledLoop(l) &&
        (/outcome|alignment/i.test(`${l.name ?? ""} ${l.label ?? ""}`) ||
          (l.fields ?? []).some((f) => /outcome/i.test(`${f?.name ?? ""} ${f?.label ?? ""}`))),
    );
  const outcomeStatementBlock = hasOutcomeSignal
    ? ("\nOUTCOME STATEMENTS (STRICT):\n" +
        "- Every course_outcome/outcome cell MUST be ONE complete, verb-prefixed outcome statement (e.g. \"CO1: Explain ...\"), measurable, phrased with a Bloom's-taxonomy verb.\n" +
        "- NEVER emit a bare outcome code (\"CO1\", \"CO 2.\") in place of the statement \u2014 the code may prefix the sentence but the full statement MUST follow it.\n")
    : "";

  // WHY: 15-30w mirrors human benchmark rubrics (20-30w behavioral sentences) — prompt is sole enforcer now.
  const hasRubricSignal =
    ((structure.variables ?? []).some(
      (v) =>
        isAiEnabledVariable(v) &&
        /assessment|rubric/i.test(`${v.label ?? ""} ${v.aiConfig?.promptHint ?? ""}`),
    ) ||
      loops.some(
        (l) =>
          isAiEnabledLoop(l) &&
          /assessment|rubric/i.test(`${l.label ?? ""} ${l.aiConfig?.promptHint ?? ""}`),
      ));
  const courseTitleForRubric = extra.courseTitle ?? extra.title;
  const courseCodeForRubric = extra.courseCode ?? extra.code;
  const courseDescForRubric = extra.courseDescription ?? extra.description;
  const isCapstoneForRubric = isCapstoneContext(courseTitleForRubric, courseCodeForRubric, courseDescForRubric, structure, lockedFields);
  // Derive rubric example from template where possible; otherwise generic. Avoid hardcoding capstone terms when template/course data lacks them.
  const genericExample = " Example GOOD cell (20 words): \"18-20: All programs pass 100% of lab test cases and the final machine problem is submitted with complete documentation and correct outputs.\"";
  let rubricExampleTail = genericExample;
  if (isCapstoneForRubric) {
    const hintTextRubric = collectTemplateSignalText(structure, lockedFields);
    const hasTemplatePrototype = /prototype|defense|chapter|manuscript/i.test(hintTextRubric);
    rubricExampleTail = hasTemplatePrototype
      ? " Example GOOD cell (20 words): \"18-20: All team members appeared ready and presentable; deliverable follows template-specified format with complete chapters and a client-validated prototype demonstrated successfully.\""
      : genericExample;
  }
  const rubricBlock = hasRubricSignal
    ? ("\nASSESSMENT MEASURES / RUBRICS:\n" +
        "- For each summative assessment task, produce a NAMED rubric titled '<Task> Rubric' (one per task, e.g. 'Midterm Project Rubric') as its own sub-table/section directly beneath that task.\n" +
        "- Each rubric table MUST contain 4-5 criterion rows and DESCENDING NUMERIC point bands per performance level: Excellent (highest band, max..min points), then Good, Satisfactory, Needs Improvement \u2014 highest band first, explicit numeric ranges in every cell (e.g. 18-20 / 14-17 / 10-13 / 0-9).\n" +
        "- In addition to numbers, EVERY band cell MUST contain a 15-30 word observable behavior sentence describing what the learner does at that level (not just numbers). COUNT YOUR WORDS — each descriptor MUST be at least 15 words (15-30 words, target 18-22 for richness). Example GOOD cell (18 words): \"18-20: All algorithms run without errors and produce correct outputs for 100% of test cases demonstrating mastery of complexity analysis.\"" + rubricExampleTail + " BAD (12 words — FAILS 15w floor): \"14-17: Submits documentation mostly complete with minor formatting errors and adequate explanations.\" BAD: \"18-20\" alone.\n" +
        "- Per-criterion band totals must sum to the task's own point value so each rubric total stays consistent with that task's weight share stated elsewhere in the syllabus.\n" +
        "- Criteria must be observable and measurable; never leave rubric cells empty or numeric-only.\n" +
        "- Do NOT use deliverable or milestone terms absent from Course Title/Description or template locked content — use only terminology grounded in those sources; introduce capstone-like milestones only when the course or template explicitly contains those terms.\n")
    : "";

  // WHY: single formula prevents contradictory weights across sections.
  const gradingSignalText = (name, label) =>
    /grading|assessment/i.test(`${name ?? ""} ${label ?? ""}`);
  const hasGradingSignal =
    (structure.variables ?? []).some((v) => gradingSignalText(v.name, v.label)) ||
    loops.some((l) => gradingSignalText(l.name, l.label));
  const gradeFormulaBlock = hasGradingSignal
    ? ("\nFINAL GRADE FORMULA (STRICT):\n" +
        "- State the final-grade computation EXACTLY ONCE as an explicit formula built from the emitted component weights, pattern: FG = <Component1>(w1) + <Component2>(w2) + ... where the weights sum to exactly 100%.\n" +
        "- Use ONLY the components and percentages present in the provided template context (including LOCKED TEMPLATE CONTENT); never invent or alter percentages that contradict the grading rows.\n" +
        "- State the institution's passing threshold ONLY IF it appears in the provided context (prompt hints or locked content); otherwise make no threshold claim.\n" +
        "- Every assessment-measures section MUST reuse THE SAME component taxonomy and weights as the grading distribution.\n")
    : "";

  // WHY: numbered single-sentence measures are machine-verifiable vs free-form prose.
  const cqiSignalText = (name, label) =>
    /quality|improvement/i.test(`${name ?? ""} ${label ?? ""}`);
  const hasCqiSignal =
    (structure.variables ?? []).some((v) => cqiSignalText(v.name, v.label)) ||
    loops.some((l) => cqiSignalText(l.name, l.label));
  const numberedMeasuresBlock = hasCqiSignal
    ? ("\nQUALITY IMPROVEMENT MEASURES (FORMAT):\n" +
        "- Emit quality-improvement content as explicitly numbered measures: \"1. ... 2. ... 3. ...\".\n" +
        "- Each numbered measure is ONE actionable sentence.\n")
    : "";

  const artifactBlock = buildArtifactAnchorBlock(structure, lockedFields, extra);
  const lpBlock = buildLearningPlanGuardBlock(structure, lockedFields);
  const outlineBlock = buildOutlineBlock(structure, mockCurriculum, extra);

  return (
    rowBlock +
    distinctnessBlock +
    outcomeStatementBlock +
    artifactBlock +
    lpBlock +
    rubricBlock +
    outlineBlock +
    gradeFormulaBlock +
    numberedMeasuresBlock +
    "\nACADEMIC CONTENT REQUIREMENTS (apply to every populated section - never output empty strings or placeholders):\n" +
    "- Tabular sections: populate EVERY row and EVERY field with complete, specific content.\n" +
    "- Learning outcomes/objectives: measurable action verbs (Bloom's taxonomy), numbered.\n" +
    "- Content areas: specific topics, not generic labels.\n" +
    "- Teaching-learning activities: name established pedagogical strategies (e.g., interactive discussion, case analysis, laboratory work, peer review).\n" +
    "- Assessment tasks: specific, measurable, and aligned with the outcome of the same row (constructive alignment).\n" +
    "- Resources/references: real, verifiable materials with author, year, title, publisher.\n" +
    "- Time frames: week ranges relative to the term (e.g., Week 1, Week 2-4).\n" +
    "- Grading/assessment weights: numeric percentages summing to 100%.\n" +
    "- Rich-text sections: complete HTML (paragraphs, lists, tables) - never empty.\n" +
    "- Formal academic register appropriate for a higher-education syllabus."
  );
}

function getSyllabusPrompt({
  mock_curriculum,
  courseTitle,
  courseDescription,
  courseCode,
  currentContents,
  instruction,
  targetSection,
  includeKeys,
  contextSections,
  structure,
  semesterContext,
  selectedPO,
  formulaHostKey,
  lockedFields,
}) {
  const programNames = getProgramNames(mock_curriculum);
  const midtermWeek = Math.floor(mock_curriculum.weeks / 2);
  const onsitePct = mock_curriculum.onsitePct ?? 70;
  const offsitePct = mock_curriculum.offsitePct ?? 30;
  const passingThresholdSentence = buildPassingThresholdSentence({ lockedFields, structure });
  const draftContext = currentContents
    ? `\n\nEXISTING SYLLABUS (use as style reference — follow its CO structure, assessment labels, TLA format, and overall tone):\n${JSON.stringify(currentContents)}`
    : "";
  const sectionContext = targetSection
    ? `\nFocus on this target section when requested: ${targetSection}.`
    : Array.isArray(includeKeys) && includeKeys.length > 0
      ? `\nFocus ONLY on these sections: ${includeKeys.join(", ")}. Do not output other sections.`
      : "";
  const instructionContext = instruction?.trim()
    ? `\nInstructor instruction: ${instruction.trim()}`
    : "";
  const contextSectionsText =
    contextSections && typeof contextSections === "object" && Object.keys(contextSections).length > 0
      ? `\n\nPREVIOUSLY GENERATED SECTIONS (AUTHORITATIVE CONTENT — already-final parts of this same syllabus; your output MUST stay consistent with them):\n${Object.entries(contextSections)
          .map(([k, v]) => `### ${k}\n${typeof v === "string" ? v : JSON.stringify(v, null, 2)}`)
          .join("\n\n")}
- Reuse the EXACT course outcome codes, numbering, and wording when building alignment matrices, assessment tables, or learning-plan outcomes.
- Reuse the EXACT grading components and percentage weights when building assessment measures or grading sections.
- Reuse the EXACT assessment task names/labels from these sections. Never renumber, rename, contradict, or invent competing values.`
      : "";

  const effectiveCourseCode = courseCode ?? mock_curriculum?.courseCode ?? "";
  const syllabusCourseGuard = `\nIMPORTANT: Course is "${courseTitle}" (${effectiveCourseCode || "no code"}). Do NOT use deliverable, milestone, or artifact terms that are not present in the Course Title/Description or the template's locked content and outline rows. Use only terminology grounded in those sources — e.g., "Midterm/Final Project", "machine problem", "lab exercise" where appropriate; include prototype/defense/publication milestones only when the course or template explicitly contains those terms.`;
  return `Design an OBE syllabus for:

Program: ${programNames}
Year Level: Year ${mock_curriculum.yearLevel}
Term: ${mock_curriculum.weeks} weeks\nSemester / Academic Year: ${semesterContext || mock_curriculum.semester || "(not set)"}\nIMPORTANT: the semester/AY header field MUST be filled with exactly: "${semesterContext || mock_curriculum.semester || "1st Semester"}"
Flexible Learning Split: ${onsitePct}% Onsite / ${offsitePct}% Offsite
Course Title: ${courseTitle}
Course Description: ${courseDescription}${syllabusCourseGuard}
IMPORTANT: Course Outcomes (COs) must describe concepts, processes, and competencies — NOT specific technologies, programming languages, frameworks, or tools mentioned in the course description.${sectionContext}${instructionContext}${draftContext}${contextSectionsText}

This term follows a ${onsitePct}/${offsitePct} onsite/offsite flexible learning split. When filling TLA (Teaching-Learning Activities) fields:
- Onsite activities = face-to-face classroom sessions
- Offsite activities = self-paced study, module-based learning, virtual consultations

CRITICAL: Week 1 MUST be "Course Orientation". Include orientation content (grading system, policies, VMG, course overview) AND the introductory topic for the course in Week 1.

CARE WEEKS: Week ${midtermWeek} and Week ${mock_curriculum.weeks} are institutional CARE Weeks (Consultation, Assessment, Reflection, Engagement). During CARE Week, students schedule appointments with instructors for course consultations regarding their class standing, address missed course requirements, and resolve academic concerns. Care-week rows should have all content fields set to institutional care week description (or leave empty if the field does not apply).\n${buildOutcomeVocabularyGuide(selectedPO)}` + getAcademicQualityBlock(structure, { lockedFields, mock_curriculum, courseTitle, courseCode: effectiveCourseCode, courseDescription }) + buildFormulaHostRule(formulaHostKey, passingThresholdSentence);
}


function getRevisionPrompt({
  mock_curriculum,
  courseTitle,
  courseDescription,
  courseCode,
  oldSyllabusContents,
  currentContents,
  instruction,
  targetSection,
  includeKeys,
  contextSections,
  structure,
  semesterContext,
  selectedPO,
  formulaHostKey,
  lockedFields,
}) {
  const programNames = getProgramNames(mock_curriculum);
  const midtermWeek = Math.floor(mock_curriculum.weeks / 2);
  const onsitePct = mock_curriculum.onsitePct ?? 70;
  const offsitePct = mock_curriculum.offsitePct ?? 30;
  const passingThresholdSentence = buildPassingThresholdSentence({ lockedFields, structure });
  const oldSyllabusText = oldSyllabusContents
    ? `\n\nOLD APPROVED SYLLABUS TO REVISE (use as BASE — keep overall structure, CO numbering style, assessment labels, TLA format, and tone; update for new term, improve where needed; do NOT regenerate from scratch):\n${JSON.stringify(oldSyllabusContents, null, 2)}`
    : "";
  const currentText = currentContents
    ? `\n\nCURRENT DRAFT CONTENTS (if any):\n${JSON.stringify(currentContents, null, 2)}`
    : "";
  const sectionContext = targetSection
    ? `\nFocus on this target section when requested: ${targetSection}.`
    : Array.isArray(includeKeys) && includeKeys.length > 0
      ? `\nFocus ONLY on these sections: ${includeKeys.join(", ")}. Do not output other sections.`
      : "";
  const instructionContext = instruction?.trim()
    ? `\nInstructor revision instruction: ${instruction.trim()}`
    : "";
  const contextSectionsText =
    contextSections && typeof contextSections === "object" && Object.keys(contextSections).length > 0
      ? `\n\nPREVIOUSLY GENERATED SECTIONS (AUTHORITATIVE CONTENT — already-final parts of this same syllabus; your output MUST stay consistent with them):\n${Object.entries(contextSections)
          .map(([k, v]) => `### ${k}\n${typeof v === "string" ? v : JSON.stringify(v, null, 2)}`)
          .join("\n\n")}
- Reuse the EXACT course outcome codes, numbering, and wording when building alignment matrices, assessment tables, or learning-plan outcomes.
- Reuse the EXACT grading components and percentage weights when building assessment measures or grading sections.
- Reuse the EXACT assessment task names/labels from these sections. Never renumber, rename, contradict, or invent competing values.`
      : "";

  const effectiveCourseCodeRev = courseCode ?? mock_curriculum?.courseCode ?? "";
  const revisionCourseGuard = `\nIMPORTANT: Course is "${courseTitle}" (${effectiveCourseCodeRev || "no code"}). Do NOT use deliverable, milestone, or artifact terms that are not present in the Course Title/Description or the template's locked content and outline rows. Use only terminology grounded in those sources — e.g., "Midterm/Final Project", "machine problem", "lab exercise" where appropriate; include prototype/defense/publication milestones only when the course or template explicitly contains those terms.`;
  return `REVISE (not regenerate) an OBE syllabus for:

Program: ${programNames}
Year Level: Year ${mock_curriculum.yearLevel}
Term: ${mock_curriculum.weeks} weeks\nSemester / Academic Year: ${semesterContext || mock_curriculum.semester || "(not set)"}\nIMPORTANT: the semester/AY header field MUST be filled with exactly: "${semesterContext || mock_curriculum.semester || "1st Semester"}"
Flexible Learning Split: ${onsitePct}% Onsite / ${offsitePct}% Offsite
Course Title: ${courseTitle}
Course Description: ${courseDescription}${revisionCourseGuard}
IMPORTANT: Course Outcomes (COs) must describe concepts, processes, and competencies — NOT specific technologies, programming languages, frameworks, or tools mentioned in the course description.${sectionContext}${oldSyllabusText}${currentText}${instructionContext}${contextSectionsText}

This term follows a ${onsitePct}/${offsitePct} onsite/offsite flexible learning split. When filling TLA (Teaching-Learning Activities) fields:
- Onsite activities = face-to-face classroom sessions
- Offsite activities = self-paced study, module-based learning, virtual consultations

CRITICAL: Week 1 MUST be "Course Orientation". Include orientation content (grading system, policies, VMG, course overview) AND the introductory topic for the course in Week 1.

CARE WEEKS: Week ${midtermWeek} and Week ${mock_curriculum.weeks} are institutional CARE Weeks (Consultation, Assessment, Reflection, Engagement). During CARE Week, students schedule appointments with instructors for course consultations regarding their class standing, address missed course requirements, and resolve academic concerns. Care-week rows should have all content fields set to institutional care week description (or leave empty if the field does not apply).

REVISION RULES:
- Use the OLD APPROVED SYLLABUS as base; preserve its structure and intent.
- Update outdated references, dates, and term-specific details for the new academic year.
- Improve clarity and alignment where the old syllabus is weak, but do not change the course's core outcomes unless instructed.
- Keep the same JSON shape and field names as the template; output valid JSON only.
${buildOutcomeVocabularyGuide(selectedPO)}
` + getAcademicQualityBlock(structure, { lockedFields, mock_curriculum, courseTitle, courseCode: effectiveCourseCodeRev, courseDescription }) + buildFormulaHostRule(formulaHostKey, passingThresholdSentence);
}

// Grade-formula host selection: the formula can only live in an AI-editable,
// unlocked section whose name/label signals assessment/grading content and that
// is part of the keys the current call will emit. Structural priority follows
// template document order (sectionOrder when enriched, else variables->loops).
const FORMULA_HOST_KEY_RE = /assessment_measures|assessment|grading|requirement/i;

function formulaHostCandidates(structure) {
  const entries = [
    ...(structure?.variables ?? []).map((v) => ({ name: v.name, label: v.label, enabled: isAiEnabledVariable(v) })),
    ...(structure?.loops ?? []).map((l) => ({ name: l.name, label: l.label, enabled: isAiEnabledLoop(l) })),
  ];
  const byName = new Map(entries.map((e) => [e.name, e]));
  const order = Array.isArray(structure?.sectionOrder)
    ? structure.sectionOrder
    : entries.map((e) => e.name);
  return order
    .map((name) => byName.get(name))
    .filter(Boolean);
}

function pickFormulaHostKey({ structure, includeKeys = null, lockedFields }) {
  const locked = new Set(Object.keys(lockedFields ?? {}));
  const candidates = formulaHostCandidates(structure).filter(
    (e) =>
      e.enabled &&
      !locked.has(e.name) &&
      FORMULA_HOST_KEY_RE.test(`${e.name ?? ""} ${e.label ?? ""}`) &&
      (!Array.isArray(includeKeys) || includeKeys.includes(e.name)),
  );
  return candidates[0]?.name ?? null;
}

function hasFormulaSignalKeys(structure) {
  return formulaHostCandidates(structure).some((e) =>
    FORMULA_HOST_KEY_RE.test(`${e.name ?? ""} ${e.label ?? ""}`),
  );
}

function buildFormulaHostRule(hostKey, passingNote = "") {
  if (!hostKey) return "";
  const noteLine = passingNote
    ? `\n- Immediately after the formula line, include this exact passing-threshold sentence: "${passingNote}"`
    : "";
  return (
    "\nFINAL GRADE FORMULA PLACEMENT:" +
    `\n- Include at the end of "${hostKey}": one line stating the final-grade formula from the provided grading distribution ` +
    "(e.g. FG = CS\u00d70.40 + Exam\u00d70.30 + Project\u00d70.30 using EXACTLY the locked/provided component names+weights)" +
    noteLine +
    "."
  );
}

/**
 * Passing-threshold detection: scan provided context ONLY (locked template
 * content, prompt hints). Returns the threshold percentage or null \u2014 never
 * invents one, so callers omit the passing note when this returns null.
 */
function findPassingThreshold(contextTexts) {
  for (const raw of contextTexts ?? []) {
    const text = String(raw ?? "");
    if (!text || !/pass/i.test(text)) continue;
    for (const sentence of text.split(/(?<=[.;\n])/)) {
      if (!/pass/i.test(sentence)) continue;
      const pctMatch = sentence.match(/(\d{1,3}(?:\.\d+)?)\s*%/);
      if (pctMatch) {
        const pct = parseFloat(pctMatch[1]);
        if (pct >= 50 && pct <= 100) return pct;
        continue;
      }
      const wordMatch = sentence.match(
        /(?:grade|score|mark|threshold|rating)[^\d%]{0,30}(\d{1,3}(?:\.\d+)?)/i,
      );
      if (wordMatch) {
        const pct = parseFloat(wordMatch[1]);
        if (pct >= 50 && pct <= 100) return pct;
      }
    }
  }
  return null;
}

/**
 * Institution-standard passing-threshold sentence derived from context, or ""
 * when no threshold appears in the provided locked content/prompt hints.
 */
function buildPassingThresholdSentence({ lockedFields, structure } = {}) {
  const texts = [
    ...Object.values(lockedFields ?? {}).map((v) => {
      try {
        return JSON.stringify(v);
      } catch (_) {
        return "";
      }
    }),
    ...(structure?.variables ?? []).flatMap((v) => [v?.label, v?.aiConfig?.promptHint]),
    ...(structure?.loops ?? []).flatMap((l) => [l?.label, l?.aiConfig?.promptHint]),
  ];
  const pct = findPassingThreshold(texts);
  return pct === null
    ? ""
    : `The passing threshold is ${pct}% \u2014 a final grade of ${pct}% or higher is PASSING.`;
}

module.exports = {
  getSystemPrompt,
  getSyllabusPrompt,
  getRevisionPrompt,
  pickFormulaHostKey,
  buildFormulaHostRule,
  hasFormulaSignalKeys,
  buildPassingThresholdSentence,
  buildAcademicQualityBlock: getAcademicQualityBlock,
};
