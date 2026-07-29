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
  referenceBookContext = "",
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

COURSE OUTCOMES:
- Cover every selected PO with at least one measurable course outcome.
- Typical count: min(${selectedPOCount}, 3) up to 15 outcomes across your curriculum loop rows.
- CO format: "CO1: [Bloom\'s verb + outcome]" — do NOT add inline PO annotations like "(PO1, PO2)" or "(Aligned PO: ...)".
- Use measured Bloom\'s verbs: Explain, Identify, Recognize, Describe, Examine, Apply, Analyze, Demonstrate, Perform. Avoid verbs above this level unless the topic genuinely requires it.

CURRICULUM FRAMEWORK TABLES:
- When the OUTPUT JSON SHAPE shows a curriculum/framework matrix as an array of 1 object, return exactly one object.
- Put multiple ILO/PEO/PO/CO entries inside their matching cell strings separated by line breaks. Do not create one row per PO or CO.

WEEKLY / TEACHING–LEARNING ROWS (when your template has a TLM-style matrix):
- CRITICAL: Your weekly matrix array MUST contain between 8 and 14 rows total (including care-week rows). Do NOT exceed 14 rows under any circumstances.
- You MUST group consecutive weeks together (e.g., "Week 1", "Weeks 2-3", "Weeks 4-5", "Weeks 6-8", etc.) to cover the full Week 1 through Week ${mock_curriculum.weeks} term while keeping the row count at 14 or fewer. Never exceed 4 weeks per group. Single-week rows are acceptable when a topic requires focused depth (e.g., standalone labs or exams), but avoid excessive fragmentation. Remember that Week ${midtermWeek} and Week ${mock_curriculum.weeks} are care-week rows, so plan instructional rows around them.
- DEPENDENCY-BASED PROGRESSION: Structure the weekly plan according to a logical learning curve. Teach foundational concepts and independent components in the first half of the term. Do not introduce complex system integrations, multi-component connections, or advanced applications until the students have mastered the individual building blocks. During your planning/thinking phase, explicitly map out the course's prerequisite dependencies to ensure the week-by-week sequence is realistic for a student.
- CRITICAL: The first weekly block (Week 1) MUST be strictly reserved for Course Orientation, grading policies, classroom rules, and institutional Vision, Mission, and Goals (VMG). Do NOT place regular course topics, coding lessons, or core instructional content in Week 1.
- Where the template separates onsite vs offsite, objectives, topics, and assessment, fill those strings clearly (onsite = in-class; offsite = independent study).
- If the TLM row shape includes "row_type", set it to "normal" for regular instructional blocks and "care_week" only for institutional care-week breaks.
- When the OUTPUT JSON SHAPE includes "row_type", you MUST include exactly TWO "care_week" rows: one at "Week ${midtermWeek}" (mid-term CARE Week) and one at "Week ${mock_curriculum.weeks}" (final CARE Week). A care-week row must have "duration" set to "Week ${midtermWeek}" or "Week ${mock_curriculum.weeks}" respectively, "row_type" set to "care_week", and all other content fields set to "CARE WEEK — Consultation, Assessment, Reflection, Engagement" (or leave empty if the field does not apply). These care weeks are institutional consultation periods for reviewing class standing and addressing missed requirements.
- Do not create care-week rows when the OUTPUT JSON SHAPE has no "row_type" key.

LEARNING OBJECTIVES (multi-line text fields):
- One or more measurable objectives per row when applicable.
- Aim for 3-5 measurable objectives per row. Start each objective with a Bloom\'s Taxonomy verb (Explain, Identify, Recognize, Describe, Examine, Apply, Analyze, Demonstrate, Perform). Avoid high-level verbs like Design, Develop, Implement, Evaluate, Create.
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
- The TLM assessment column MUST include both "Midterm Project" and "Midterm Examination" as items in the row covering the midterm period (the row just before or at the CARE week).
- The TLM assessment column MUST include both "Final Project" and "Final Examination" as items in the last instructional row before the final CARE week.
- Course Requirements time frames MUST align with the TLM weeks where these projects appear.
- TLM Assessment column entries must be 2-4 newline-separated labels per row, e.g.:
  Participation
  Learning Activity
  Quiz
  Reuse the same short set of labels (2-4 items) across most rows rather than varying per row. Add exam or project labels only when the row is an exam/project milestone. Do NOT add descriptions, explanations, or sentences.
- TLM TLA (Onsite/Offsite) column entries must be 3-5 newline-separated labels per row for Onsite, e.g.:
  Live Lecture
  Module-Based Learning
  Assigned Reading
  Interactive Quiz/Q&A
  Vary the combination across rows. Offsite can be 0-2 labels (can be left empty for some rows). Do NOT write descriptive sentences.
- Course Requirements describe the PROJECT output per grading period. Exam is described separately (if applicable).
- Course Requirement format for the project: "[Project Name] – [Sentence 1]. [Sentence 2]." Example:
  "Web Front-End Development – A responsive, interactive website using HTML, CSS, and EJS for dynamic client-side templating. This project focuses on mastering the front-end user experience."
- If the course has a SEPARATE written examination (not folded into the project), add a new line below the project:
  "Written Examination: [1 sentence describing what it covers and which weeks, e.g., A major laboratory examination covering topics from Weeks 1 to 9.]"
- DECIDE whether to include the written examination line based on the course description. Include it for courses with significant theoretical/analytical content (e.g., frameworks, standards, architectures, management). Skip it for purely practical/skills-based courses (e.g., programming, web development, tools) where the project itself serves as the examination.
- CRITICAL: The project description must be exactly 2 full sentences. The written examination line must be exactly 1 sentence. Example format:
  Project line — "Web Front-End Development – [What the student builds — specific technology and scope]. [What this demonstrates or assesses — skills or concepts covered]."
  Exam line     — "Written Examination: A major examination covering topics from Weeks 2 to 9."
  Project: exactly 2 full sentences. Exam: exactly 1 full sentence. Do not deviate.

GRADING SYSTEM (when your template has grading fields):
- Use two-period grading: Midterm and Finals only.
- Lab course weight: Class Standing 40%, Examination 30%, Project 30%.
- Include the computation formulas:
  Midterm Grade = Class Standing (0.40) + Examination (0.30) + Project (0.30)
  Tentative Final Grade = Class Standing (0.40) + Examination (0.30) + Project (0.30)
  Final Grade = (Midterm Grade + Tentative Final Grade) / 2

${
  referenceBookContext
    ? `REFERENCES / RESOURCES LOOPS:
- CRITICAL: Your "references" array MUST cite books from the "PROVIDED REFERENCE BOOKS" list below.
- ${referenceBookContext.split("\n").filter(Boolean).length < 10 ? `Only ${referenceBookContext.split("\n").filter(Boolean).length} books were found in the catalog; use ALL of them and do NOT fabricate additional books.` : `Include at least 10 of the most relevant provided books.`}
- Do NOT invent, hallucinate, or recall any textbooks from your own weights. Cite ONLY titles that appear in the provided list.
- Use the EXACT title, authors, and year shown in the list. Format each as an ACM-style citation: 'Author, A., and Author, B. 2025. Book Title. Publisher.'
- If the publisher is not shown in the list, omit it entirely — never write the literal word "Publisher".
- Output ONLY the clean citation string — no notes, no justifications.
- Every author name, publication year, title, and publisher in your output MUST match the provided list verbatim. Never fabricate details.`
    : withBookLookup
    ? `REFERENCES / RESOURCES LOOPS:
- CRITICAL: Your references array MUST contain at least 10 items.
- Every citation MUST correspond to a book returned by the \`lookup_book\` tool. Do NOT invent or recall textbooks from your own weights.
- Use the exact title, authors, and year from the tool results. ACM-style citation: 'Author, A. 2025. Book Title. Publisher.' Output ONLY the citation.
- Every author name, publication year, title, and publisher in your output MUST match the tool results verbatim. Never fabricate details.`
    : `REFERENCES / RESOURCES LOOPS:
- CRITICAL: Your references array MUST contain at least 10 items.
- Prefer ${currentYear - 5}\u2013${currentYear} sources; use ACM-style citation strings: 'Author, A., and Author, B. 2025. Book Title. Publisher.' Do NOT fabricate books that do not exist \u2014 only cite sources you are confident are real.
- For every reference, include authors, year, title, and publisher. Never invent ISBNs or DOIs.`
}

${
  referenceBookContext
    ? `\nPROVIDED REFERENCE BOOKS (you MUST cite ONLY from this list; do not invent others):\n${referenceBookContext}\n`
    : ""
}
Selected Program Outcomes (${selectedPOCount}):
${selectedPOText}

OUTPUT JSON SHAPE (must match response schema):
${jsonShapeGuide}
${
  withBookLookup && !referenceBookContext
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
  const midtermWeek = Math.floor(mock_curriculum.weeks / 2);
  const onsitePct = mock_curriculum.onsitePct ?? 70;
  const offsitePct = mock_curriculum.offsitePct ?? 30;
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
Flexible Learning Split: ${onsitePct}% Onsite / ${offsitePct}% Offsite
Course Title: ${courseTitle}
Course Description: ${courseDescription}${sectionContext}${instructionContext}${draftContext}

This term follows a ${onsitePct}/${offsitePct} onsite/offsite flexible learning split. When filling TLA (Teaching-Learning Activities) fields:
- Onsite activities = face-to-face classroom sessions
- Offsite activities = self-paced study, module-based learning, virtual consultations

CRITICAL: Week 1 MUST be strictly "Course Orientation".
- Week 1 course outcomes (CO) and learning objectives (LO) should ONLY be about understanding grading systems, classroom rules, and VMG.
- Week 1 course content/topics and activities should ONLY be about orientation, syllabus discussion, and icebreakers/diagnostics.
- Do NOT place core course topics (like coding, database design, REST APIs, or server-side concepts) in Week 1. All core course topics must start in Week 2/3.

CARE WEEKS: Week ${midtermWeek} and Week ${mock_curriculum.weeks} are institutional CARE Weeks (Consultation, Assessment, Reflection, Engagement). During CARE Week, students schedule appointments with instructors for course consultations regarding their class standing, address missed course requirements, and resolve academic concerns. Care-week rows should have all content fields filled with "CARE WEEK — Consultation, Assessment, Reflection, Engagement" (or leave empty if the field does not apply).`;
}

module.exports = {
  getSystemPrompt,
  getSyllabusPrompt,
};
