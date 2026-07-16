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
const { createLLMClient } = require("./llm/client");
const bookLookupService = require("../book-lookup/bookLookup.service");
const { lookupBookFunctionDeclaration } = require("../book-lookup/integrations/ai-tool-definition");
const { DEFAULT_MAX_RESULTS, MAX_MAX_RESULTS } = require("../book-lookup/utils/constants");
const ragService = require("../book-lookup/infrastructure/rag");

const llm = createLLMClient();

// Convert lookupBookFunctionDeclaration to OpenAI tools format
const lookupBookTool = {
  type: "function",
  function: {
    name: lookupBookFunctionDeclaration.name,
    description: lookupBookFunctionDeclaration.description,
    parameters: lookupBookFunctionDeclaration.parameters,
  },
};

// Zod schema for tool-call arguments
const toolArgsSchema = z.object({
  query: z.string().min(1, "query must not be empty"),
  maxResults: z.number().int().min(1).max(MAX_MAX_RESULTS).optional(),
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

  const programs = context.programs ?? [];
  const mock_curriculum = {
    weeks: 18,
    programs: programs.map((program) => ({
      name: program.name,
    })),
    yearLevel: context.yearLevel,
  };

  let systemPrompt = getSystemPrompt({
    mock_curriculum,
    currentYear,
    selectedPO: effectiveSelectedPO,
    jsonShapeGuide:
      mode === "section"
        ? `${jsonShapeGuide}\n\nSECTION MODE: emit only the properties for the focused section (schema is restricted).`
        : jsonShapeGuide,
    withBookLookup,
  });

  // Thinking is enabled for local provider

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

async function generateOnce({
  systemPrompt,
  syllabusPrompt,
  responseSchema,
  zodSchema,
  structure,
  schemaOptions,
}) {
  const messages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: syllabusPrompt },
  ];

  const result = await llm.chatCompletion({
    messages,
    responseFormat: {
      type: "json_schema",
      json_schema: {
        name: "syllabus",
        schema: responseSchema,
      },
    },
    temperature: 0.2,
    maxTokens: 16000,
    thinking: true,
  });

  const validated = parseAndValidate(result.text, zodSchema, structure, schemaOptions);
  return { text: validated, sources: [], usedBookLookup: false, books: [] };
}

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

  // Turn 1: Ask model if it needs book lookup
  const firstTurnSystemPrompt = `${systemPrompt}\n\nIMPORTANT: You are currently in the RESEARCH & PLANNING stage. If you need to look up or search for textbooks in the catalog, you MUST call the \`lookup_book\` tool now. Do NOT generate the final syllabus JSON in this turn if you are calling the tool. Only generate the syllabus JSON if you decide NO search is needed.`;

  const firstTurn = await llm.chatCompletion({
    messages: [
      { role: "system", content: firstTurnSystemPrompt },
      { role: "user", content: enrichedPrompt },
    ],
    tools: [lookupBookTool],
    temperature: 0.2,
    maxTokens: 4096,
    thinking: true,
  });

  const toolCalls = firstTurn.toolCalls;

  if (!toolCalls || toolCalls.length === 0) {
    // Model did not call the tool — fall back to single-turn with RAG
    const result = await llm.chatCompletion({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: enrichedPrompt },
      ],
      responseFormat: {
        type: "json_schema",
        json_schema: { name: "syllabus", schema: responseSchema },
      },
      temperature: 0.2,
      maxTokens: 16000,
      thinking: true,
    });

    const validated = parseAndValidate(result.text, zodSchema, structure, schemaOptions);
    return { text: validated, sources: [], usedBookLookup: false, books: [] };
  }

  // Execute tool calls in parallel
  const booksMap = new Map();
  const toolOutputs = [];
  const executedBooks = [];

  for (const toolCall of toolCalls) {
    if (toolCall.function?.name !== lookupBookFunctionDeclaration.name) continue;

    // Parse tool call arguments
    let toolArgs;
    try {
      const args = typeof toolCall.function.arguments === "string"
        ? JSON.parse(toolCall.function.arguments)
        : toolCall.function.arguments;
      toolArgs = toolArgsSchema.parse(args);
    } catch (validationError) {
      console.error("[ai.service] lookup_book arguments validation failed:", validationError);
      continue;
    }

    // Execute the tool
    try {
      const foundBooks = await bookLookupService.searchBooks({
        query: toolArgs.query,
        limit: toolArgs.maxResults ?? DEFAULT_MAX_RESULTS,
      });

      for (const book of foundBooks) {
        const key = book.isbn13 || book.title;
        if (!booksMap.has(key)) {
          booksMap.set(key, book);
          executedBooks.push(book);
        }
      }

      toolOutputs.push({
        role: "tool",
        tool_call_id: toolCall.id,
        content: JSON.stringify({ books: foundBooks }),
      });
    } catch (toolError) {
      console.error("[ai.service] lookup_book tool execution failed:", toolError);
      toolOutputs.push({
        role: "tool",
        tool_call_id: toolCall.id,
        content: JSON.stringify({ error: "Tool execution failed" }),
      });
    }
  }

  // If no tool calls were successfully parsed/executed, fall back
  if (toolOutputs.length === 0) {
    const result = await llm.chatCompletion({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: enrichedPrompt },
      ],
      responseFormat: {
        type: "json_schema",
        json_schema: { name: "syllabus", schema: responseSchema },
      },
      temperature: 0.2,
      maxTokens: 16000,
      thinking: true,
    });

    const validated = parseAndValidate(result.text, zodSchema, structure, schemaOptions);
    return { text: validated, sources: [], usedBookLookup: false, books: [] };
  }

  // Turn 2: Feed tool results back and get final syllabus
  const secondTurn = await llm.chatCompletion({
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: enrichedPrompt },
      { role: "assistant", content: firstTurn.text || "", tool_calls: toolCalls },
      ...toolOutputs,
    ],
    responseFormat: {
      type: "json_schema",
      json_schema: { name: "syllabus", schema: responseSchema },
    },
    temperature: 0.2,
    maxTokens: 16000,
    thinking: true,
  });

  const validated = parseAndValidate(secondTurn.text, zodSchema, structure, schemaOptions);
  return { text: validated, sources: [], usedBookLookup: true, books: executedBooks };
}

function parseAndValidate(rawText, zodSchema, structure, schemaOptions) {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const err = new AppError("AI returned invalid JSON", 502);
    err.status = "AI_INVALID_JSON";
    throw err;
  }

  try {
    const coerced = coerceAiStringsFromStructure(parsed, structure, schemaOptions);
    return zodSchema.parse(coerced);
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
}

async function doesCourseExist(courseId) {
  return await prisma.courses.findUnique({
    where: { id: courseId },
    select: { title: true },
  });
}

async function getCourseContext({
  courseId,
  courseDescription,
  yearLevel,
  selectedPO,
}) {
  const course = await doesCourseExist(courseId);

  const template = await prisma.template.findFirst({
    where: { status: "active" },
    select: { structure: true },
  });

  return {
    course,
    template,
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
      courseId: true,
      curriculumId: true,
      courses: { select: { title: true } },
      template: { select: { structure: true } },
    },
  });

  if (!syllabus) {
    throw new AppError("Syllabus not found", 404);
  }

  let courseDescription = "";
  let programs = [];

  if (syllabus.curriculumId && syllabus.courseId) {
    const curriculumCourse = await prisma.curriculumCourse.findUnique({
      where: {
        curriculumId_courseId: {
          curriculumId: syllabus.curriculumId,
          courseId: syllabus.courseId,
        },
      },
      select: {
        courseDescription: true,
        curriculum: {
          select: {
            program: { select: { name: true } },
          },
        },
      },
    });

    courseDescription = curriculumCourse?.courseDescription ?? "";
    programs = curriculumCourse?.curriculum?.program ? [curriculumCourse.curriculum.program] : [];
  }

  return {
    course: syllabus.courses,
    template: syllabus.template,
    yearLevel: syllabus.yearLevel,
    programs,
    effectiveCourseDescription: courseDescription,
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
