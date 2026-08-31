function parseProgramOutcomesFromPlainText(raw) {
  if (typeof raw !== "string" || !raw.trim()) return [];
  const clean = raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const lines = raw.includes("\n") ? raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : [clean];
  const outcomes = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/<[^>]+>/g, " ").trim();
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

function parseProgramOutcomes(raw) {
  if (Array.isArray(raw)) {
    return raw
      .map((po, i) => {
        if (typeof po === "string") {
          const parsed = parseProgramOutcomesFromPlainText(po);
          if (parsed.length > 0) return parsed[0];
          return { id: `PO${i + 1}`, text: po.trim() };
        }
        if (po && typeof po === "object") {
          const text = po.text ?? po.description ?? po.label ?? po.outcome ?? po.program_outcome ?? "";
          const id = po.id ?? (po.outcome || po.program_outcome ? parseProgramOutcomesFromPlainText(text)[0]?.id : null) ?? `PO${i + 1}`;
          const cleanText = typeof text === "string" ? text.replace(/^PO\s*\d+\s*[:.-]?\s*/i, "").trim() : "";
          return {
            id,
            text: cleanText || text,
          };
        }
        return null;
      })
      .filter((po) => po && po.text);
  }

  if (typeof raw === "string" && raw.trim()) {
    const fromHtml = parseProgramOutcomesFromHtml(raw);
    if (fromHtml.length > 0) return fromHtml;
    return parseProgramOutcomesFromPlainText(raw);
  }

  return [];
}

function findProgramOutcomesInLockedFields(lockedFields) {
  if (!lockedFields || typeof lockedFields !== "object") return [];

  for (const val of Object.values(lockedFields)) {
    if (!val) continue;

    // 1. Array of table rows or strings
    if (Array.isArray(val) && val.length > 0) {
      const candidates = [];
      for (const row of val) {
        if (!row) continue;
        if (typeof row === "string") {
          const parsed = parseProgramOutcomes(row);
          if (parsed.length > 0) candidates.push(...parsed);
        } else if (typeof row === "object") {
          for (const cellVal of Object.values(row)) {
            if (typeof cellVal === "string" && cellVal.trim()) {
              const parsed = parseProgramOutcomes(cellVal);
              if (parsed.length > 0) candidates.push(...parsed);
            }
          }
        }
      }

      if (candidates.length > 0) {
        const seen = new Set();
        const unique = candidates.filter((c) => {
          if (seen.has(c.id)) return false;
          seen.add(c.id);
          return true;
        });
        if (unique.length > 0) return unique;
      }
    }

    // 2. Single text / HTML block containing PO1
    if (typeof val === "string" && /PO\s*1\b/i.test(val)) {
      const parsed = parseProgramOutcomes(val);
      if (parsed.length > 0) return parsed;
    }
  }

  return [];
}

module.exports = { parseProgramOutcomes, findProgramOutcomesInLockedFields };
