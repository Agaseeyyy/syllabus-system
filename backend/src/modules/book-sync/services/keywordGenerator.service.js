const { GoogleGenAI } = require("@google/genai");

const genai = new GoogleGenAI({
  apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
});

const PRIMARY_MODEL = "gemma-4-31b-it";
const FALLBACK_MODEL = "gemini-flash-lite-latest";

const KEYWORD_PROMPT = `You are a library science assistant specializing in academic textbook discovery. Given a list of academic course titles, generate comprehensive OpenLibrary search queries to find ALL relevant textbooks.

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

async function callModel(model, prompt) {
  const response = await genai.models.generateContent({
    model,
    contents: prompt,
    config: {
      temperature: 0.4,
      maxOutputTokens: 4096,
      responseMimeType: "application/json",
    },
  });

  return response.text;
}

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

  try {
    const text = await callModel(PRIMARY_MODEL, prompt);
    return parseKeywords(text);
  } catch (err) {
    console.warn(`[keywordGenerator] ${PRIMARY_MODEL} failed, trying ${FALLBACK_MODEL}:`, err?.message);
    const text = await callModel(FALLBACK_MODEL, prompt);
    return parseKeywords(text);
  }
}

module.exports = { generateKeywords };
