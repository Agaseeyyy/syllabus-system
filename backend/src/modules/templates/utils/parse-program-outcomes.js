function parseProgramOutcomes(raw) {
  if (Array.isArray(raw)) {
    return raw
      .map((po, i) => ({
        id: po.id ?? `PO${i + 1}`,
        text: po.text ?? po.description ?? po.label ?? "",
      }))
      .filter((po) => po.text);
  }

  if (typeof raw === "string" && raw.trim()) {
    return parseProgramOutcomesFromHtml(raw);
  }

  return [];
}

function parseProgramOutcomesFromHtml(raw) {
  const outcomes = [];
  const poPattern =
    /<strong>\s*(PO\d+)\s*[:.)]?\s*<\/strong>\s*([\s\S]*?)(?=<strong>|$)/gi;
  let match;
  while ((match = poPattern.exec(raw)) !== null) {
    const id = match[1].trim();
    const text = match[2].replace(/<[^>]+>/g, "").trim();
    if (text) outcomes.push({ id, text });
  }
  return outcomes;
}

function findProgramOutcomesInLockedFields(lockedFields) {
  if (!lockedFields || typeof lockedFields !== "object") return [];

  // 1. Top-level program_outcomes
  if (lockedFields.program_outcomes) {
    return parseProgramOutcomes(lockedFields.program_outcomes);
  }

  // 2. Inside any loop's rows (e.g., outcome_matrix[0].program_outcomes)
  for (const [key, val] of Object.entries(lockedFields)) {
    if (!Array.isArray(val) || val.length === 0) continue;
    for (const row of val) {
      if (row && typeof row === "object" && typeof row.program_outcomes === "string") {
        return parseProgramOutcomesFromHtml(row.program_outcomes);
      }
    }
  }

  return [];
}

module.exports = { parseProgramOutcomes, findProgramOutcomesInLockedFields };
