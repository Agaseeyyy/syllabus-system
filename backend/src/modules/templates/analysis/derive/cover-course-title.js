"use strict";

function comparableFieldText(value) {
  return String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

// Some templates repeat the course title on the cover and in Course Information.
// Map the cover copy to the same course binding so residual cleanup preserves it.
function addCoverCourseTitleVariable(result, semanticStructure) {
  const variables = result.variables ?? [];
  const sections = semanticStructure?.sections ?? [];
  const courseTitle = variables.find((variable) => variable.binding === "course_title");
  if (!courseTitle) return false;

  const savedValue = result.lockedFields?.find((field) => field.name === courseTitle.name)?.value;
  const courseTitleKey = comparableFieldText(
    savedValue ?? courseTitle.value ?? courseTitle.defaultValue ?? courseTitle.exampleContent,
  );
  if (!courseTitleKey) return false;

  const sectionsById = new Map(sections.map((section) => [section.blockId, section]));
  const termFields = variables.filter((variable) =>
    ["semester", "academic_year"].includes(variable.binding),
  );

  for (const termField of termFields) {
    const termSection = sectionsById.get(termField.source?.blockId);
    if (termSection?.type !== "paragraph") continue;

    const termIndex = sections.indexOf(termSection);
    if (termIndex < 0) continue;

    const nearbyParagraphs = sections
      .slice(Math.max(0, termIndex - 6), termIndex)
      .filter((section) => section.type === "paragraph")
      .reverse();
    const coverTitle = nearbyParagraphs.find((section) => {
      const sameLayout = section.align === termSection.align &&
        (Number(section.indLeft) || 0) === (Number(termSection.indLeft) || 0);
      return sameLayout && comparableFieldText(section.fullText ?? section.text) === courseTitleKey;
    });
    if (!coverTitle || variables.some((variable) => variable.source?.blockId === coverTitle.blockId)) {
      continue;
    }

    const names = new Set(variables.map((variable) => variable.name));
    let name = "course_title_cover";
    for (let suffix = 2; names.has(name); suffix += 1) name = `course_title_cover_${suffix}`;

    variables.push({
      name,
      label: "Course Title",
      binding: "course_title",
      valueSource: "course",
      locked: true,
      aiConfig: { enabled: false },
      source: {
        blockId: coverTitle.blockId,
        bodyIndex: coverTitle.bodyIndex,
        sectionTitle: termField.source?.sectionTitle,
      },
    });
    return true;
  }

  return false;
}

module.exports = { addCoverCourseTitleVariable };
