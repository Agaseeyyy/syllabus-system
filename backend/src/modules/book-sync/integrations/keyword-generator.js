const { generateText } = require("ai");
const { getVercelModel } = require("../../../shared/lib/llm-client");

const KEYWORD_PROMPT = `You are a library science assistant specializing in academic textbook discovery. Given a list of academic course titles, generate comprehensive search queries to find ALL relevant textbooks.

For each course, generate keywords covering:
- Core textbook terms
- Specific topics and subtopics
- Reference book terms (e.g., "handbook", "manual", "guide")
- Beginner/advanced variants (e.g., "introduction", "advanced", "essentials")
- Related fields and interdisciplinary topics

Generate 10-15 keywords per course. Be thorough — more keywords = more book resources found.

Rules:
- Keep each query short (2-5 words)
- Use lowercase
- Include the word "textbook" or "book" in some queries

Return ONLY a valid JSON object with this schema, no markdown or other text:
{"courses": [{"title": "original course title", "keywords": ["keyword1", "keyword2"]}]}

IMPORTANT: Do NOT think or output any chain-of-thought, reasoning, or <thought> blocks. Go straight to generating the requested JSON output.`;

async function generateKeywords(courses) {
  if (!courses || courses.length === 0) return [];

  const courseList = courses
    .map((c) => {
      let line = `- ${c.title}`;
      if (c.courseDescription?.trim()) {
        line += `: ${c.courseDescription.trim()}`;
      }
      return line;
    })
    .join("\n");

  const prompt = `${KEYWORD_PROMPT}\n\nCourses:\n${courseList}`;

  try {
    const result = await generateText({
      model: getVercelModel(),
      prompt,
      temperature: 0.4,
      maxTokens: 4096,
    });

    const text = (result.text || "").trim();
    const firstBrace = text.indexOf("{");
    const lastBrace = text.lastIndexOf("}");
    if (firstBrace === -1 || lastBrace === -1) {
      console.warn(`[keywordGenerator] No JSON found in response`);
      return [];
    }

    const parsed = JSON.parse(text.substring(firstBrace, lastBrace + 1));

    const allKeywords = [];
    for (const course of parsed.courses || []) {
      for (const kw of course.keywords || []) {
        if (kw && typeof kw === "string" && kw.trim().length > 0) {
          allKeywords.push(kw.trim());
        }
      }
    }

    return [...new Set(allKeywords)];
  } catch (err) {
    console.warn(`[keywordGenerator] Failed to generate keywords:`, err?.message);
    return [];
  }
}

module.exports = { generateKeywords };
