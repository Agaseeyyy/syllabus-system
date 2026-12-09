"use strict";

// Download names follow the PDF convention the app already uses: the course
// code plus the course title, so a folder of exports is identifiable without
// opening the file. The template name is only a fallback (an unsaved draft).
function plainText(value) {
  return String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function descriptiveDocxFilename(contents, fallbackName = "syllabus") {
  const code = plainText(contents?.course_code);
  const title = plainText(contents?.course_title);
  const base = [code, title].filter(Boolean).join(" - ")
    || plainText(contents?.course_title)
    || plainText(fallbackName)
    || "syllabus";
  return `${base}.docx`;
}

module.exports = { descriptiveDocxFilename };
