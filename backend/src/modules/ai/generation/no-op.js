"use strict";

const NO_CHANGE_MESSAGE = "No changes were requested. The syllabus remains unchanged.";

const NO_CHANGE_PATTERNS = [
  /^(?:please\s+)?(?:do\s+not|don't|dont)\s+change\s+(?:anything|the\s+syllabus|it)(?:\s+in\s+(?:the\s+)?[^.;]+)?[.!]?\s*(?:the\s+syllabus\s+is\s+complete(?:\s+and\s+correct)?[.!]?)?$/i,
  /^(?:please\s+)?no\s+changes?\s+(?:are\s+)?(?:needed|required|requested)[.!]?\s*$/i,
  /^(?:please\s+)?(?:leave|keep)\s+(?:it|the\s+syllabus|everything|all\s+content)\s+(?:as\s+is|unchanged)[.!]?\s*$/i,
  /^(?:please\s+)?nothing\s+(?:needs?\s+to|should)\s+change[.!]?\s*$/i,
];

function isExplicitNoChangeInstruction(instruction) {
  const text = String(instruction ?? "").trim();
  return text.length > 0 && NO_CHANGE_PATTERNS.some(pattern => pattern.test(text));
}

function isNoChangeOutcome(error) {
  if (error?.reasonCode !== "CONSTRAINT_VIOLATION") return false;
  return /\bno edits planned\b|\bno changes? (?:were|are) (?:requested|needed|required)\b|\bwill remain unchanged\b/i
    .test(String(error.message ?? ""));
}

module.exports = {
  NO_CHANGE_MESSAGE,
  isExplicitNoChangeInstruction,
  isNoChangeOutcome,
};
