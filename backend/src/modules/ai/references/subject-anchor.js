"use strict";

// Authority lines the embedding anchor checks judge candidates against: the
// course title+code line and a truncated description. Shared by the
// search-tool topic gate and the repair title floor so both measure the
// same subject the same way.
function buildSubjectAuthorityLines(subject) {
  const authorityLines = [];
  if (subject?.title || subject?.code) {
    authorityLines.push([subject.title, subject.code].filter(Boolean).join(" — "));
  }
  if (subject?.description) authorityLines.push(String(subject.description).slice(0, 1500));
  return authorityLines;
}

// Shared cap for model-facing subject topic lines: dedupe, 200 characters per
// line, at most 12 lines. One definition so the outcome-line extraction, the
// scheduled-blocks lookup subject, and the relevance-filter course context
// cannot drift apart on the bound.
function capTopicLines(lines) {
  return [...new Set((Array.isArray(lines) ? lines : [])
    .map((line) => String(line ?? "").trim())
    .filter(Boolean))]
    .map((line) => line.slice(0, 200))
    .slice(0, 12);
}

module.exports = { buildSubjectAuthorityLines, capTopicLines };
