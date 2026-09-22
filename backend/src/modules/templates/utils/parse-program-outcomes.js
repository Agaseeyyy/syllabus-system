const OUTCOME_LABEL_LEAD_PATTERN = /^PO\s*\d+\s*[:.)\]]/i;

function visibleText(value) {
  return String(value ?? "").replace(/<[^>]*>/g, " ").trim();
}

function startsWithOutcomeLabel(value) {
  return OUTCOME_LABEL_LEAD_PATTERN.test(visibleText(value));
}

// Two or more distinct numbered PO labels in one cell means the template stacks
// every outcome into a single cell instead of using one row per PO.
function isStackedOutcomeText(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  const ids = new Set();
  for (const m of visibleText(value).matchAll(/\bPO\s*(\d+)\s*[:.)\]]/gi)) ids.add(m[1]);
  return ids.size >= 2;
}

function parseProgramOutcomesFromPlainText(raw, { requireLabels = false } = {}) {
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
    } else if (!requireLabels && line.length > 5) {
      outcomes.push({ id: `PO${outcomes.length + 1}`, text: line });
    }
  }
  return outcomes;
}

function parseProgramOutcomesFromHtml(raw) {
  const outcomes = [];
  // Stop at the next PO label, paragraph start/end, or the string end — NOT at
  // any <strong>: templates bold stray fragments (e.g. "<strong> </strong>")
  // right after the label, which truncated the description and dropped the PO.
  const poPattern =
    /<strong>\s*(PO\d+)\s*[:.)]?\s*<\/strong>\s*([\s\S]*?)(?=<strong>\s*PO\s*\d+|<p[\s/>]|<\/p>|$)/gi;
  let match;
  while ((match = poPattern.exec(raw)) !== null) {
    const id = match[1].trim();
    const text = match[2]
      .replace(/<[^>]+>/g, " ")
      .replace(/^[\s:.)-]+/, "")
      .replace(/\s+/g, " ")
      .trim();
    if (text) outcomes.push({ id, text });
  }
  return outcomes;
}

function parseProgramOutcomes(raw, options = {}) {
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
    return parseProgramOutcomesFromPlainText(raw, options);
  }

  return [];
}

function findProgramOutcomesInLockedFields(lockedFields) {
  if (!lockedFields || typeof lockedFields !== "object") return [];

  // The catalog is authoritative for the wizard, so only cells that visibly
  // lead with a "PO<n>:" label may contribute. Without this gate, PI or
  // prose cells got PO ids invented for them by the lenient fallback.
  const catalogOptions = { requireLabels: true };
  for (const val of Object.values(lockedFields)) {
    if (!val) continue;

    // 1. Array of table rows or strings
    if (Array.isArray(val) && val.length > 0) {
      const candidates = [];
      for (const row of val) {
        if (!row) continue;
        if (typeof row === "string") {
          if (startsWithOutcomeLabel(row)) {
            const parsed = parseProgramOutcomes(row, catalogOptions);
            if (parsed.length > 0) candidates.push(...parsed);
          }
        } else if (typeof row === "object") {
          for (const cellVal of Object.values(row)) {
            if (typeof cellVal === "string" && startsWithOutcomeLabel(cellVal)) {
              const parsed = parseProgramOutcomes(cellVal, catalogOptions);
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
      const parsed = parseProgramOutcomes(val, catalogOptions);
      if (parsed.length > 0) return parsed;
    }
  }

  return [];
}

module.exports = {
  parseProgramOutcomes,
  findProgramOutcomesInLockedFields,
  isStackedOutcomeText,
  startsWithOutcomeLabel,
};
