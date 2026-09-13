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

module.exports = { buildSubjectAuthorityLines };
