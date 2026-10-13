const { AppError } = require("../../../shared/utils/AppError");
const { getTopicContentField } = require("@syllabus-system/shared");
const { suggestCourseSdgs } = require("../../sdg");
const { mapDocumentSdgs } = require("../../sdg");

async function suggestSyllabusSdgs(id, user, suppliedContents) {
  const syllabus = await require("../syllabus.service").findSyllabusById(id, user);
  if (!["DRAFT", "REVISION"].includes(syllabus.status)) throw new AppError("SDG suggestions are available for editable drafts.", 400);
  const contents = suppliedContents ?? syllabus.contents;
  const descriptionField = syllabus.template.structure.variables?.find(field => field.binding === "course_description");
  const description = descriptionField ? contents[descriptionField.name] : "";
  const topics = (syllabus.template.structure.loops ?? []).flatMap(loop => {
    const field = getTopicContentField(loop);
    return field && Array.isArray(contents[loop.name])
      ? contents[loop.name].map(row => String(row[field.name] ?? "").slice(0, 3000)).filter(Boolean) : [];
  });
  return suggestCourseSdgs({ title: syllabus.courses?.title, description, topics });
}

async function mapSyllabusSdgs(id, user, suppliedContents) {
  const syllabus = await require("../syllabus.service").findSyllabusById(id, user);
  if (!["DRAFT", "REVISION"].includes(syllabus.status)) throw new AppError("SDG mapping is available for editable drafts.", 400);
  return mapDocumentSdgs(suppliedContents ?? syllabus.contents, syllabus.template.structure);
}

module.exports = { suggestSyllabusSdgs, mapSyllabusSdgs };
