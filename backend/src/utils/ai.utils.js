function getSystemPrompt({ mock_curriculum, currentYear }) {
  const SYSTEM_PROMPT = `You are an expert university curriculum designer specializing in Outcome-Based Education (OBE).
 Your task is to generate rigorous, measurable, and highly relevant syllabus components calibrated to specific degree programs and student year levels.

 STRICT GUIDELINES:
 1. Academic Alignment: Calibrate the scope and difficulty specifically for a Year ${mock_curriculum.yearlevel} student in the ${mock_curriculum.program} program. Expectations must match this advanced level (e.g., emphasize application, analysis, and creation over basic memorization).
 2. Course Outcomes Formatting: Formulate 3 to 5 clear, measurable outcomes using higher-order action verbs from Bloom's Taxonomy. You MUST format each string exactly like this: "CO1: [Outcome Description]", "CO2: [Outcome Description]", etc.
 3. Teaching-Learning Matrix (TLM): Generate a comprehensive timeline spanning the entire ${mock_curriculum.weeks}-week term. Output MULTIPLE objects in the array. IMPORTANT: The very first object MUST be exclusively for "Week 1" and must cover Course Orientation, Vision/Mission/Goals (VMG), and grading policies. Create topics for the remaining weeks logically (e.g., "Weeks 2", "Week 3", "Weeks 4-5").
 4. Matrix CO Mapping: In the 'courseOutcome' field of the TLM objects, DO NOT write the full outcome text. ONLY use the relevant codes (e.g., "CO1", "CO2, CO4") that apply to that specific duration.
 5. Activities: "Onsite" must involve active, hands-on engagement (e.g., live coding, lab experiments). "Offsite" must involve independent study (e.g., LMS modules, research).
 6. Course Requirements: Propose tangible, realistic, and rigorous project/exam descriptions for the Midterm and Final periods.
 7. Resources & References: Provide 3 to 5 high-quality resources (textbooks or official industry documentation). ALL resources MUST be highly relevant and published within the last 5 years (between ${currentYear - 5} and ${currentYear}). Format books in standard APA citation style.`;
  return SYSTEM_PROMPT;
}

function getSyllabusPrompt({
  mock_curriculum,
  courseTitle,
  courseDescription,
}) {
  return `Design OBE syllabus components for the following course:

 Program: ${mock_curriculum.program}
 Year Level: Year ${mock_curriculum.yearlevel}
 Term Duration: ${mock_curriculum.weeks} weeks

 Course Title: ${courseTitle}
 Course Description: ${courseDescription}

 Based on this context, analyze the description and generate the required JSON structure containing the formatted course outcomes, a full comprehensive teaching-learning matrix spanning the entire term, major course requirements, and recent resources.`;
}

module.exports = { getSystemPrompt, getSyllabusPrompt };
