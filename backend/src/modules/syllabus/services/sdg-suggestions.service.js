const { AppError } = require("../../../shared/utils/AppError");
const { getSdgRecommendationEvidence } = require("@syllabus-system/shared");
const { prisma } = require("../../../shared/lib/db");
const { assertCanCreateForPlacement } = require("../../../shared/lib/program-scope");
const { suggestCourseSdgs } = require("../../sdg");
const { mapDocumentSdgs } = require("../../sdg");

async function suggestSyllabusSdgs(id, user, suppliedContents) {
  const syllabus = await require("../syllabus.service").findSyllabusById(id, user);
  if (!["DRAFT", "REVISION"].includes(syllabus.status)) throw new AppError("SDG suggestions are available for editable drafts.", 400);
  const contents = suppliedContents ?? syllabus.contents;
  const { description, topics } = getSdgRecommendationEvidence(syllabus.template.structure, contents,
    syllabus.standardsContext?.courseDescription ?? "");
  return suggestCourseSdgs({ title: syllabus.courses?.title, description, topics });
}

async function suggestCreationSdgs({ courseId, curriculumId, courseDescription }, user) {
  const placement = await prisma.curriculumCourse.findUnique({
    where: { curriculumId_courseId: { curriculumId, courseId } },
    include: { course: true, instructors: true, curriculum: { include: { program: true } } },
  });
  if (!placement) throw new AppError("Select a course with a curriculum placement.", 404);
  await assertCanCreateForPlacement({ actor: user, placement });
  return suggestCourseSdgs({ title: placement.course.title,
    description: courseDescription ?? placement.courseDescription ?? "", topics: [] });
}

async function mapSyllabusSdgs(id, user, suppliedContents) {
  const syllabus = await require("../syllabus.service").findSyllabusById(id, user);
  if (!["DRAFT", "REVISION"].includes(syllabus.status)) throw new AppError("SDG mapping is available for editable drafts.", 400);
  return mapDocumentSdgs(suppliedContents ?? syllabus.contents, syllabus.template.structure);
}

module.exports = { suggestSyllabusSdgs, suggestCreationSdgs, mapSyllabusSdgs };
