const { createLLMClient } = require("../../ai/llm/client");

const llm = createLLMClient();

const KEYWORD_PROMPT = `You are a library science assistant specializing in academic textbook discovery. Given a list of academic course titles, generate comprehensive search queries to find ALL relevant textbooks.

For each course, generate keywords covering:
- Core textbook terms
- Related programming languages (e.g., "Python", "Java", "C++")
- Specific topics and subtopics
- Tool names (e.g., "MySQL", "React", "Docker")
- Reference book terms (e.g., "handbook", "manual", "guide")
- Beginner/advanced variants (e.g., "introduction", "advanced", "essentials")
- Related fields and interdisciplinary topics

Generate 10-15 keywords per course. Be thorough — more keywords = more book resources found.

Rules:
- Keep each query short (2-5 words)
- Use lowercase
- Include the word "textbook" or "book" in some queries
- Return ONLY valid JSON, no markdown

Output format:
{
  "courses": [
    {
      "title": "original course title",
      "keywords": ["keyword1", "keyword2", ...]
    }
  ]
}`;

const KEYWORD_SCHEMA = {
  type: "object",
  properties: {
    courses: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          keywords: { type: "array", items: { type: "string" } },
        },
        required: ["title", "keywords"],
      },
    },
  },
  required: ["courses"],
};

function parseKeywords(text) {
  const parsed = JSON.parse(text);

  const allKeywords = [];
  for (const course of parsed.courses || []) {
    for (const kw of course.keywords || []) {
      if (kw && typeof kw === "string" && kw.trim().length > 0) {
        allKeywords.push(kw.trim());
      }
    }
  }

  return [...new Set(allKeywords)];
}

async function generateKeywords(courses) {
  if (!courses || courses.length === 0) return [];

  const courseList = courses
    .map((c) => `- ${c.title}`)
    .join("\n");

  const prompt = `${KEYWORD_PROMPT}\n\nCourses:\n${courseList}`;
  const systemPrompt = `IMPORTANT: Do NOT think or output any chain-of-thought, reasoning, or <thought> blocks. Go straight to generating the requested JSON output matching the response schema format.`;

  try {
    const result = await llm.chatCompletion({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: prompt }
      ],
      responseFormat: {
        type: "json_schema",
        json_schema: {
          name: "keywords",
          schema: KEYWORD_SCHEMA,
        },
      },
      temperature: 0.4,
      maxTokens: 4096,
    });

    return parseKeywords(result.text);
  } catch (err) {
    console.warn(`[keywordGenerator] Failed to generate keywords:`, err?.message);
    return [];
  }
}

module.exports = { generateKeywords };
