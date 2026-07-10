const { z } = require("zod");
const {
  getSystemPrompt,
  getSyllabusPrompt,
  withRetry,
} = require("./utils/ai.utils");
const {
  buildGeminiResponseSchema,
  buildJsonShapeGuide,
  buildZodSchema,
  assertSchemaNotEmpty,
  coerceAiStringsFromStructure,
} = require("../templates/utils/ai-template-schema.utils");
const { prisma } = require("../../config/db");
const { AppError } = require("../../utils/app-error.utils");
const { GoogleGenAI, ThinkingLevel } = require("@google/genai");

const genai = new GoogleGenAI({
  apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
  httpOptions: {
    retryOptions: {
      attempts: 10,
    },
  },
});

async function generateSyllabusSuggestion({
  syllabusId,
  mode = "full",
  targetSection,
  currentContents,
  instruction,
  courseId,
  courseDescription,
  yearLevel,
  selectedPO,
}) {
  const currentYear = new Date().getFullYear();
  const context = syllabusId
    ? await getSyllabusContext(syllabusId)
    : await getCourseContext({
        courseId,
        courseDescription,
        yearLevel,
        selectedPO,
      });
  const { course, template, effectiveCourseDescription, effectiveSelectedPO } =
    context;

  if (!course) {
    throw new AppError("Course not found", 404);
  }

  if (!effectiveCourseDescription?.trim()) {
    throw new AppError("Course description is required for AI generation", 400);
  }

  if (!Array.isArray(effectiveSelectedPO) || effectiveSelectedPO.length === 0) {
    throw new AppError("Select at least one Program Outcome first", 400);
  }

  const structure = template?.structure;
  if (!structure || typeof structure !== "object") {
    throw new AppError(
      "Syllabus template structure is required for AI generation",
      400,
    );
  }

  if (mode === "section" && !targetSection?.trim()) {
    throw new AppError(
      "Section target is required for section generation",
      400,
    );
  }

  const schemaOptions = {
    mode,
    targetSection: mode === "section" ? targetSection.trim() : undefined,
  };

  const responseSchema = buildGeminiResponseSchema(structure, schemaOptions);

  try {
    assertSchemaNotEmpty(responseSchema, mode, schemaOptions.targetSection);
  } catch (error) {
    throw new AppError(error.message ?? "Invalid AI template schema", 400);
  }

  const zodSchema = buildZodSchema(structure, schemaOptions);
  const jsonShapeGuide = buildJsonShapeGuide(structure);

  console.log("zodSchema", zodSchema, "jsonShapeGuide", jsonShapeGuide);
  const mock_curriculum = {
    weeks: 18,
    programs: course.programs.map((program) => ({
      name: program.name,
    })),
    yearLevel: context.yearLevel,
  };

  const systemPrompt = getSystemPrompt({
    mock_curriculum,
    currentYear,
    selectedPO: effectiveSelectedPO,
    jsonShapeGuide:
      mode === "section"
        ? `${jsonShapeGuide}\n\nSECTION MODE: emit only the properties for the focused section (schema is restricted).`
        : jsonShapeGuide,
  });

  const syllabusPrompt = getSyllabusPrompt({
    mock_curriculum,
    courseTitle: course.title,
    courseDescription: effectiveCourseDescription,
    currentContents,
    instruction,
    targetSection: mode === "section" ? targetSection : undefined,
  });

  const result = await withRetry(() =>
    generateOnce({
      systemPrompt,
      syllabusPrompt,
      responseSchema,
      zodSchema,
      structure,
      schemaOptions,
    }),
  );

  const suggestion =
    mode === "section"
      ? pickSection(result.text, schemaOptions.targetSection)
      : result.text;

  return {
    mode,
    targetSection: mode === "section" ? schemaOptions.targetSection : undefined,
    suggestion,
    sources: result.sources,
    templateStructure: template?.structure,
  };
}

async function generateOnce({
  systemPrompt,
  syllabusPrompt,
  responseSchema,
  zodSchema,
  structure,
  schemaOptions,
}) {
  const stream = await genai.models.generateContentStream({
    model: "gemma-4-31b-it",
    contents: syllabusPrompt,
    config: {
      systemInstruction: systemPrompt,
      tools: [{ googleSearch: {} }],
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.MINIMAL,
      },
      responseMimeType: "application/json",
      responseSchema,
      temperature: 0.2,
      maxOutputTokens: 16000,
    },
  });

  let rawText = "";
  const sourceMap = new Map();

  for await (const chunk of stream) {
    if (chunk.text) {
      rawText += chunk.text;
    }

    console.log("chunk", chunk.text);
    const groundingChunks =
      chunk.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];

    for (const groundingChunk of groundingChunks) {
      const web = groundingChunk.web;

      if (!web?.uri) continue;

      sourceMap.set(web.uri, {
        title: web.title ?? web.uri,
        uri: web.uri,
      });
    }
  }

  let parsed;

  try {
    parsed = JSON.parse(rawText);
  } catch {
    const err = new AppError("AI returned invalid JSON", 502);
    err.status = "AI_INVALID_JSON";
    throw err;
  }

  let validated;

  try {
    const coerced = coerceAiStringsFromStructure(
      parsed,
      structure,
      schemaOptions,
    );
    validated = zodSchema.parse(coerced);
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new AppError(
        `AI output failed validation: ${error.issues
          .map((issue) =>
            [issue.path.length ? issue.path.join(".") : null, issue.message]
              .filter(Boolean)
              .join(" — "),
          )
          .join("; ")}`,
        502,
      );
    }

    throw error;
  }

  return {
    text: validated,
    sources: Array.from(sourceMap.values()),
  };
}

async function doesCourseExist(courseId) {
  return await prisma.courses.findUnique({
    where: {
      id: courseId,
    },
    select: {
      title: true,
      courseDescription: true,
      programs: {
        select: {
          name: true,
        },
      },
    },
  });
}

async function getCourseContext({
  courseId,
  courseDescription,
  yearLevel,
  selectedPO,
}) {
  const course = await doesCourseExist(courseId);

  return {
    course,
    template: null,
    yearLevel,
    effectiveCourseDescription: course?.courseDescription ?? courseDescription,
    effectiveSelectedPO: selectedPO,
  };
}

async function getSyllabusContext(syllabusId) {
  const syllabus = await prisma.syllabus.findUnique({
    where: { id: syllabusId },
    select: {
      yearLevel: true,
      selectedProgramOutcomes: true,
      courses: {
        select: {
          title: true,
          programs: {
            select: {
              name: true,
            },
          },
        },
      },
      curriculum: {
        select: {
          courseDescription: true,
        },
      },
      template: {
        select: {
          structure: true,
        },
      },
    },
  });

  if (!syllabus) {
    throw new AppError("Syllabus not found", 404);
  }

  return {
    course: syllabus.courses,
    template: syllabus.template,
    yearLevel: syllabus.yearLevel,
    effectiveCourseDescription: syllabus.curriculum?.courseDescription ?? "",
    effectiveSelectedPO: syllabus.selectedProgramOutcomes,
  };
}

function pickSection(suggestion, targetSection) {
  if (!targetSection) return suggestion;

  if (!Object.prototype.hasOwnProperty.call(suggestion, targetSection)) {
    throw new AppError(
      `AI response did not include template section "${targetSection}"`,
      502,
    );
  }

  return { [targetSection]: suggestion[targetSection] };
}

module.exports = {
  generateSyllabusSuggestion,
};
