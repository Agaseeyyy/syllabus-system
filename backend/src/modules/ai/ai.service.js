const { z } = require("zod");
const {
  getSystemPrompt,
  getSyllabusPrompt,
} = require("./utils/prompts");
const { withRetry } = require("./utils/retry");
const {
  buildGeminiResponseSchema,
  buildJsonShapeGuide,
  buildZodSchema,
  assertSchemaNotEmpty,
  coerceAiStringsFromStructure,
} = require("../templates/utils/ai-template-schema");
const { prisma } = require("../../config/db");
const { AppError } = require("../../utils/AppError");
const { GoogleGenAI, ThinkingLevel } = require("@google/genai");
const bookLookupService = require("../book-lookup/bookLookup.service");
const { lookupBookFunctionDeclaration } = require("../book-lookup/integrations/ai-tool-definition");
const { DEFAULT_MAX_RESULTS } = require("../book-lookup/utils/constants");
const ragService = require("../book-lookup/infrastructure/rag");

const genai = new GoogleGenAI({
  apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
  httpOptions: {
    retryOptions: {
      attempts: 10,
    },
  },
});

const PRIMARY_MODEL = "gemma-4-31b-it";
const FALLBACK_TOOL_MODEL = "gemini-2.0-flash";

// Zod schema for tool-call arguments (defense in depth — the SDK already
// validates against the function declaration, but we re-validate before
// executing the tool).
const toolArgsSchema = z.object({
  query: z.string().min(1, "query must not be empty"),
  maxResults: z.number().int().min(1).max(10).optional(),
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
  withBookLookup = false,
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
  const programs = context.programs ?? [];
  const mock_curriculum = {
    weeks: 18,
    programs: programs.map((program) => ({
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
    withBookLookup,
  });

  const syllabusPrompt = getSyllabusPrompt({
    mock_curriculum,
    courseTitle: course.title,
    courseDescription: effectiveCourseDescription,
    currentContents,
    instruction,
    targetSection: mode === "section" ? targetSection : undefined,
  });

  const result = withBookLookup
    ? await withRetry(() =>
        generateWithBookLookup({
          systemPrompt,
          syllabusPrompt,
          responseSchema,
          zodSchema,
          structure,
          schemaOptions,
          courseTitle: course.title,
          courseDescription: effectiveCourseDescription,
        }),
      )
    : await withRetry(() =>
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
    usedBookLookup: Boolean(result.usedBookLookup),
    books: result.books ?? [],
  };
}

/**
 * Single-turn streaming generation. Unchanged from the original path —
 * kept identical to preserve existing behaviour when `withBookLookup` is
 * false. Also used as a fallback when the two-turn path decides not to
 * call the tool.
 */
async function generateOnce({
  systemPrompt,
  syllabusPrompt,
  responseSchema,
  zodSchema,
  structure,
  schemaOptions,
}) {
  const stream = await genai.models.generateContentStream({
    model: PRIMARY_MODEL,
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

  const { text, sources } = await consumeStream(stream, zodSchema, structure, schemaOptions);
  return { text, sources, usedBookLookup: false, books: [] };
}

/**
 * Two-turn generation with `lookup_book` tool calling.
 *
 * Turn 1: ask the model (non-streaming) which book to look up.
 *   - Use `functionDeclarations` only — no `responseSchema` / `responseMimeType`.
 *   - If the model declines to call a tool, or calls a different tool, fall
 *     back to the single-turn `googleSearch` path.
 *   - If the primary model rejects function declarations, retry once with
 *     `gemini-2.0-flash` for the first turn only.
 *
 * Turn 2: stream the final syllabus JSON, attaching the function response
 * to the conversation and validating against the syllabus responseSchema.
 */
async function generateWithBookLookup({
  systemPrompt,
  syllabusPrompt,
  responseSchema,
  zodSchema,
  structure,
  schemaOptions,
  courseTitle,
  courseDescription,
}) {
  let ragContext = "";
  try {
    const chunks = await ragService.searchChunks(
      `${courseTitle} ${courseDescription}`,
      { limit: 5, minSimilarity: 0.3 },
    );
    if (chunks.length > 0) {
      ragContext = "\n\n## Relevant Book Content\n" +
        chunks.map((c) =>
          `### ${c.bookTitle} (chunk ${c.chunkIndex})\n${c.content}`
        ).join("\n\n");
    }
  } catch (_) {}

  const enrichedPrompt = ragContext
    ? `${syllabusPrompt}\n\nUse the following book content as reference for creating the syllabus:${ragContext}`
    : syllabusPrompt;

  let firstTurn;
  try {
    firstTurn = await callModelForToolCall({
      model: PRIMARY_MODEL,
      systemPrompt,
      syllabusPrompt: enrichedPrompt,
    });
  } catch (primaryError) {
    const shouldFallback = isLikelyUnsupportedFunctionCallError(primaryError);
    if (!shouldFallback) {
      throw primaryError;
    }

    console.warn(
      `[ai.service] ${PRIMARY_MODEL} rejected function declarations; retrying first turn with ${FALLBACK_TOOL_MODEL}.`,
      primaryError?.message,
    );

    try {
      firstTurn = await callModelForToolCall({
        model: FALLBACK_TOOL_MODEL,
        systemPrompt,
        syllabusPrompt: enrichedPrompt,
      });
    } catch (fallbackError) {
      console.warn(
        "[ai.service] Fallback tool-call model also failed; falling back to single-turn googleSearch path.",
        fallbackError?.message,
      );
      return await generateOnce({
        systemPrompt,
        syllabusPrompt: enrichedPrompt,
        responseSchema,
        zodSchema,
        structure,
        schemaOptions,
      });
    }
  }

  const functionCall = extractLookupBookCall(firstTurn);

  if (!functionCall) {
    // Model did not call the tool. Fall back to the standard single-turn
    // path with googleSearch grounding.
    return await generateOnce({
      systemPrompt,
      syllabusPrompt: enrichedPrompt,
      responseSchema,
      zodSchema,
      structure,
      schemaOptions,
    });
  }

  let toolArgs;
  try {
    toolArgs = toolArgsSchema.parse(functionCall.args ?? {});
  } catch (validationError) {
    console.error(
      "[ai.service] lookup_book arguments failed Zod validation; falling back to single-turn path.",
      validationError,
    );
    return await generateOnce({
      systemPrompt,
      syllabusPrompt,
      responseSchema,
      zodSchema,
      structure,
      schemaOptions,
    });
  }

  let books = [];
  try {
    books = await bookLookupService.searchBooks({
      query: toolArgs.query,
      limit: toolArgs.maxResults ?? DEFAULT_MAX_RESULTS,
    });
  } catch (toolError) {
    console.error("[ai.service] lookup_book tool execution failed:", toolError);
    return await generateOnce({
      systemPrompt,
      syllabusPrompt: enrichedPrompt,
      responseSchema,
      zodSchema,
      structure,
      schemaOptions,
    });
  }

  const contents = [
    { role: "user", parts: [{ text: enrichedPrompt }] },
    {
      role: "model",
      parts: [{ functionCall: { name: functionCall.name, args: functionCall.args ?? {} } }],
    },
    {
      role: "function",
      parts: [
        {
          functionResponse: {
            name: functionCall.name,
            response: { books },
          },
        },
      ],
    },
  ];

  let stream;
  try {
    stream = await genai.models.generateContentStream({
      model: PRIMARY_MODEL,
      contents,
      config: {
        systemInstruction: systemPrompt,
        tools: [{ functionDeclarations: [lookupBookFunctionDeclaration] }],
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.MINIMAL,
        },
        responseMimeType: "application/json",
        responseSchema,
        temperature: 0.2,
        maxOutputTokens: 16000,
      },
    });
  } catch (secondTurnError) {
    // If the second turn fails with the same tool-related error, fall back
    // to the single-turn path so the user still gets a syllabus.
    if (isLikelyUnsupportedFunctionCallError(secondTurnError)) {
      console.warn(
        "[ai.service] Second turn rejected function-call history; falling back to single-turn path.",
        secondTurnError?.message,
      );
      return await generateOnce({
        systemPrompt,
        syllabusPrompt,
        responseSchema,
        zodSchema,
        structure,
        schemaOptions,
      });
    }
    throw secondTurnError;
  }

  const { text, sources } = await consumeStream(
    stream,
    zodSchema,
    structure,
    schemaOptions,
  );
  return { text, sources, usedBookLookup: true, books };
}

/**
 * Non-streaming call that asks the model which book(s) to look up.
 * Returns the raw `GenerateContentResponse` from the SDK.
 */
async function callModelForToolCall({ model, systemPrompt, syllabusPrompt }) {
  return await genai.models.generateContent({
    model,
    contents: syllabusPrompt,
    config: {
      systemInstruction: systemPrompt,
      tools: [{ functionDeclarations: [lookupBookFunctionDeclaration] }],
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.MINIMAL,
      },
      temperature: 0.2,
      maxOutputTokens: 4096,
    },
  });
}

/**
 * Walk the candidate parts looking for a `lookup_book` function call.
 * Returns `{ name, args }` or `null` if no matching call was found.
 */
function extractLookupBookCall(result) {
  const parts =
    result?.candidates?.[0]?.content?.parts ??
    result?.response?.candidates?.[0]?.content?.parts ??
    [];

  for (const part of parts) {
    if (!part?.functionCall) continue;

    const { name, args } = part.functionCall;
    if (name !== lookupBookFunctionDeclaration.name) continue;

    return { name, args: args ?? {} };
  }

  return null;
}

/**
 * Heuristic — does this error suggest the model rejected function calling?
 * Covers common Google GenAI error shapes: invalid argument, unsupported,
 * bad request, etc.
 */
function isLikelyUnsupportedFunctionCallError(error) {
  if (!error) return false;

  const status = error?.status ?? error?.code;
  const message = String(error?.message ?? "").toLowerCase();

  if (status === 400 || status === "INVALID_ARGUMENT") {
    return (
      message.includes("function") ||
      message.includes("tool") ||
      message.includes("unsupported")
    );
  }

  return (
    message.includes("function calling") ||
    message.includes("function declaration") ||
    message.includes("tools") && message.includes("not supported") ||
    message.includes("does not support")
  );
}

/**
 * Consume a content stream, accumulate text + grounding sources, then parse
 * and Zod-validate the final payload against the syllabus responseSchema.
 */
async function consumeStream(stream, zodSchema, structure, schemaOptions) {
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
    programs: [],
    effectiveCourseDescription: courseDescription,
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
        },
      },
      curriculum: {
        select: {
          courseDescription: true,
          program: { select: { name: true } },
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
    programs: syllabus.curriculum?.program ? [syllabus.curriculum.program] : [],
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
