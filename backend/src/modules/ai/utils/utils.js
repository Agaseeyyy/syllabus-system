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
function getSystemPrompt({
  mock_curriculum,
  currentYear,
  selectedPO,
  jsonShapeGuide,
  withBookLookup = false,
}) {
  const programNames = getProgramNames(mock_curriculum);
  const selectedPOText = formatSelectedPO(selectedPO);
  const selectedPOCount = Array.isArray(selectedPO) ? selectedPO.length : 0;

  return `You are an expert OBE curriculum designer for ${programNames}, Year ${mock_curriculum.yearLevel}.

Generate a ${mock_curriculum.weeks}-week syllabus with these rules:

CRITICAL OUTPUT RULES:
- Return only one raw JSON object.
- Do not wrap the output in markdown.
- Use EXACTLY the property names listed under OUTPUT JSON SHAPE (same spelling and casing as the template).

COURSE OUTCOMES:
- Cover every selected PO with at least one measurable course outcome.
- Typical count: min(${selectedPOCount}, 3) up to 10 outcomes when your schema asks for multiple rows in the curriculum/outcomes loop.
- Prefer lines like: "CO1: [Bloom's verb + outcome] (Aligned PO: PO1, PO2)" in whichever outcome field your template provides.

CURRICULUM FRAMEWORK TABLES:
- When the OUTPUT JSON SHAPE shows a curriculum/framework matrix as an array of 1 object, return exactly one object.
- Put multiple ILO/PEO/PO/CO entries inside their matching cell strings separated by line breaks. Do not create one row per PO or CO.

WEEKLY / TEACHING–LEARNING ROWS (when your template has a TLM-style matrix):
- Each row is one instructional block, not necessarily a single calendar week. Put the real time span in the template's week/duration field (e.g. "Week 1", "Week 2", "Weeks 3-4", "Weeks 5-7").
- Use roughly 8–12 rows total for that matrix (see OUTPUT JSON SHAPE). Mix single-week rows and multi-week spans.
- The rows must collectively cover the full Week 1 through Week ${mock_curriculum.weeks} term with no missing weeks. Do not stop at Week 1.
- The first block often covers orientation, VMG, and grading policies.
- Where the template separates onsite vs offsite, objectives, topics, and assessment, fill those strings clearly (onsite = in-class; offsite = independent study).
- If the TLM row shape includes "row_type", set it to "normal" for regular instructional blocks and "care_week" only for institutional care-week breaks. Care-week rows should have a duration and no lesson content, topics, activities, or assessments.
- Do not create care-week rows when the OUTPUT JSON SHAPE has no "row_type" key.
- Only create care-week rows when the confirmed template schema exposes care-week controls and the user's instruction or existing draft asks for them.

LEARNING OBJECTIVES (multi-line text fields):
- One or more measurable objectives per row when applicable.
- Start each objective with a Bloom's Taxonomy verb (Identify, Explain, Describe, Apply, Analyze, Examine, Design, Develop, Implement, Evaluate, Create).
- Separate objectives with line breaks; avoid long paragraphs.

TOPICS / COURSE CONTENT (multi-line text fields):
- Main topic title, then subtopics on separate lines — not one long paragraph.

ASSESSMENTS & REQUIREMENTS:
- Describe tangible projects, exams, or performances where midterm/final (or equivalent) fields exist.
- Always add in front: "Project/Exam/Performance: [description]" when a midterm/final field is present e.g, "Midterm Exam: [description]" or "Final Project: [description]"
- 2-3 sentences each fields

REFERENCES / RESOURCES LOOPS:
- Prefer ${currentYear - 5}–${currentYear} sources; use ACM-style citation strings.
- Meet the minimum row count required by the schema when present.

Selected Program Outcomes (${selectedPOCount}):
${selectedPOText}

OUTPUT JSON SHAPE (must match response schema):
${jsonShapeGuide}
${
  withBookLookup
    ? `\nTOOLS:
- You have access to a \`lookup_book\` tool that searches the local school library catalog.
- Call it when the syllabus needs a primary textbook, supplementary reading, or reference material; you may call it at most once.
- After receiving the book results, continue and produce the full syllabus JSON in your final answer (do NOT echo the tool result back).`
    : ""
}
`;
}

function getSyllabusPrompt({
  mock_curriculum,
  courseTitle,
  courseDescription,
  currentContents,
  instruction,
  targetSection,
}) {
  const programNames = getProgramNames(mock_curriculum);
  const draftContext = currentContents
    ? `\n\nCurrent Draft JSON:\n${JSON.stringify(currentContents)}`
    : "";
  const sectionContext = targetSection
    ? `\nFocus on this target section when requested: ${targetSection}.`
    : "";
  const instructionContext = instruction?.trim()
    ? `\nInstructor instruction: ${instruction.trim()}`
    : "";

  return `Design an OBE syllabus for:

Program: ${programNames}
Year Level: Year ${mock_curriculum.yearLevel}
Term: ${mock_curriculum.weeks} weeks
Course Title: ${courseTitle}
Course Description: ${courseDescription}${sectionContext}${instructionContext}${draftContext}`;
}

function isRetryableGoogleError(error) {
  const message = String(error?.message ?? "");

  return (
    error?.code === 429 ||
    error?.code === 500 ||
    error?.code === 502 ||
    error?.code === 503 ||
    error?.status === 429 ||
    error?.status === 500 ||
    error?.status === 502 ||
    error?.status === 503 ||
    error?.status === "AI_INVALID_JSON" ||
    error?.status === "RESOURCE_EXHAUSTED" ||
    error?.status === "INTERNAL" ||
    error?.status === "UNAVAILABLE" ||
    message.includes("RESOURCE_EXHAUSTED") ||
    message.includes("INTERNAL") ||
    message.includes("UNAVAILABLE") ||
    message.includes("high demand") ||
    message.includes("quota") ||
    message.includes("rate limit")
  );
}

async function withRetry(fn, attempts = 10) {
  let lastError;

  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;

      console.warn(`Attempt ${i + 1}/${attempts} failed`, error.message);

      if (!isRetryableGoogleError(error)) {
        throw error;
      }

      await new Promise((resolve) =>
        setTimeout(resolve, Math.min(30000, 1000 * 2 ** i)),
      );
    }
  }

  throw lastError;
}

module.exports = {
  getSystemPrompt,
  getSyllabusPrompt,
  withRetry,
};
