const { streamText, Output, stepCountIs } = require("ai");

const { google } = require("@ai-sdk/google");
const { z } = require("zod");
const { getSystemPrompt, getSyllabusPrompt } = require("../utils/ai.utils");
const { prisma } = require("../config/db");
const { AppError } = require("../utils/app-error.utils");

const aiModel = google("gemini-2.5-flash");
const syllabusSchema = z.object({
  courseOutcome: z.array(z.string()),
  teacherLearningMatrix: z.array(
    z.object({
      duration: z.string(),
      courseOutcome: z.string(),
      learningObjective: z.string(),
      courseContent: z.string(),
      teacherLearningActivities: z.object({
        onsite: z.array(z.string()),
        offsite: z.array(z.string()),
      }),
      assessmentTask: z.string(),
    }),
  ),
  courseRequirements: z.object({
    midterm: z.string(),
    final: z.string(),
  }),
  resources: z.array(z.string()),
});

async function generateSyllabusSuggestion({ courseId, courseDescription }) {
  const currentYear = new Date().getFullYear();
  const mock_curriculum = {
    weeks: 18,
    program: "BSIT",
    yearlevel: 3,
  };

  const course = await prisma.courses.findUnique({
    where: {
      id: courseId,
    },
    select: {
      title: true,
      courseDescription: true,
    },
  });

  if (!course) {
    throw new AppError("Course not found", 404);
  }

  const systemPrompt = getSystemPrompt({ mock_curriculum, currentYear });
  const syllabusPrompt = getSyllabusPrompt({
    mock_curriculum,
    courseTitle: course.title,
    courseDescription: courseDescription ?? course.courseDescription,
  });
  const tools = {
    google_search: google.tools.googleSearch({}),
  };

  const result = streamText({
    model: aiModel,
    system: systemPrompt,
    prompt: syllabusPrompt,
    tools,
    output: Output.object({
      schema: syllabusSchema,
    }),
    stopWhen: stepCountIs(3),
    temperature: 0.1,
  });

  for await (const chunk of result.partialOutputStream) {
    console.clear();
    console.dir(chunk, { depth: null });
  }

  const finalResult = result.output;

  return finalResult;
}

module.exports = {
  generateSyllabusSuggestion,
};
