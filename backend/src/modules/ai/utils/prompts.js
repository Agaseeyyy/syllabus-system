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
- CRITICAL: Your weekly matrix array MUST contain between 8 and 12 rows total. Do NOT exceed 12 rows under any circumstances.
- You MUST group weeks together (e.g., "Week 1", "Weeks 2-3", "Weeks 4-5", "Weeks 6-8", etc.) to cover the full Week 1 through Week ${mock_curriculum.weeks} term while keeping the row count at 12 or fewer.
- DEPENDENCY-BASED PROGRESSION: Structure the weekly plan according to a logical learning curve. Teach foundational concepts and independent components in the first half of the term. Do not introduce complex system integrations, multi-component connections, or advanced applications until the students have mastered the individual building blocks. During your planning/thinking phase, explicitly map out the course's prerequisite dependencies to ensure the week-by-week sequence is realistic for a student.
- CRITICAL: The first weekly block (Week 1) MUST be strictly reserved for Course Orientation, grading policies, classroom rules, and institutional Vision, Mission, and Goals (VMG). Do NOT place regular course topics, coding lessons, or core instructional content in Week 1.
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

${
  withBookLookup
    ? `REFERENCES / RESOURCES LOOPS:
- CRITICAL: Your references array MUST contain at least 10 items.
- Every citation in the "references" array MUST correspond directly to a book actually returned in the \`lookup_book\` tool results or the provided RAG context.
- Do NOT invent, hallucinate, or recall any textbook citations from your own weights. Select the 10 most relevant books from the search results to populate this list.
- Use the exact title, authors, and metadata returned in the search results to form clean ACM-style citation strings (e.g., 'Author, A., & Author, B. (Year). Book Title. Publisher.'). Do NOT output just the title; you MUST include the authors and year when available in the search results.
- Do NOT append any explanatory notes, parenthetical justifications (such as "(Reference material...)"), or extra annotations to the citation. Output ONLY the clean academic citation string.`
    : `REFERENCES / RESOURCES LOOPS:
- CRITICAL: Your references array MUST contain at least 10 items.
- Prefer ${currentYear - 5}–${currentYear} sources; use ACM-style citation strings.`
}

Selected Program Outcomes (${selectedPOCount}):
${selectedPOText}

OUTPUT JSON SHAPE (must match response schema):
${jsonShapeGuide}
${
  withBookLookup
    ? `\nTOOLS:
- You have access to a \`lookup_book\` tool that searches the local school library catalog.
- IMPORTANT: You MUST verify and search for authoritative textbooks using the \`lookup_book\` tool before generating the syllabus references. Do NOT hallucinate textbook references.
- You can search for multiple different topics or titles simultaneously by emitting multiple parallel \`lookup_book\` tool calls (e.g., one search for the main course title, and another for a key sub-topic).
- After receiving the book results, continue and produce the full syllabus JSON in your final answer.`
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

module.exports = {
  getSystemPrompt,
  getSyllabusPrompt,
};
