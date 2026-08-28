function parseProgramOutcomesFromPlainText(raw) {
  if (typeof raw !== "string" || !raw.trim()) return [];
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const outcomes = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const match = line.match(/^(?:PO\s*(\d+)|\((\w+)\)|([a-z0-9]+)[.)])\s*[:.-]?\s*(.*)/i);
    if (match) {
      const id = match[1] ? `PO${match[1]}` : match[2] ? `PO${match[2]}` : match[3] ? `PO${match[3]}` : `PO${i + 1}`;
      const text = (match[4] || "").trim() || line;
      outcomes.push({ id, text });
    } else if (line.length > 5) {
      outcomes.push({ id: `PO${outcomes.length + 1}`, text: line });
    }
  }
  return outcomes;
}

function parseProgramOutcomes(raw) {
  if (Array.isArray(raw)) {
    return raw
      .map((po, i) => {
        if (typeof po === "string") {
          return { id: `PO${i + 1}`, text: po.trim() };
        }
        return {
          id: po?.id ?? `PO${i + 1}`,
          text: po?.text ?? po?.description ?? po?.label ?? "",
        };
      })
      .filter((po) => po.text);
  }

  if (typeof raw === "string" && raw.trim()) {
    const fromHtml = parseProgramOutcomesFromHtml(raw);
    if (fromHtml.length > 0) return fromHtml;
    return parseProgramOutcomesFromPlainText(raw);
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
  for (const val of Object.values(lockedFields)) {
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
