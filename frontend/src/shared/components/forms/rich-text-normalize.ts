/** Round widths to integer percentages, correcting the last column so the row sums to exactly 100. */
function toPercentages(widths: number[], total: number): number[] {
  const percentages = widths.map((w) => Math.round((w / total) * 100));
  const sumPct = percentages.reduce((a, b) => a + b, 0);
  if (sumPct !== 100 && percentages.length > 0) {
    percentages[percentages.length - 1] += 100 - sumPct;
  }
  return percentages;
}

function readTableSpan(attrs: string, name: "colspan" | "rowspan"): number {
  const value = Number(attrs.match(new RegExp(`\\b${name}=["']?(\\d+)`, "i"))?.[1] ?? 1);
  return Number.isInteger(value) ? Math.min(50, Math.max(1, value)) : 1;
}

function getLogicalColumnCount(tableInner: string): number {
  const rowRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  const cellRegex = /<t[dh]\b([^>]*)>/gi;
  const occupiedRows: number[] = [];
  let maxColumns = 0;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(tableInner)) !== null) {
    const rowColumns = new Set<number>();
    let column = 0;
    cellRegex.lastIndex = 0;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRegex.exec(rowMatch[1])) !== null) {
      while ((occupiedRows[column] ?? 0) > 0) column += 1;
      const colspan = readTableSpan(cellMatch[1], "colspan");
      const rowspan = readTableSpan(cellMatch[1], "rowspan");
      for (let offset = 0; offset < colspan; offset += 1) {
        rowColumns.add(column + offset);
        if (rowspan > 1) occupiedRows[column + offset] = Math.max(occupiedRows[column + offset] ?? 0, rowspan);
      }
      column += colspan;
    }
    maxColumns = Math.max(maxColumns, column, ...[...rowColumns].map((value) => value + 1));
    for (let index = 0; index < occupiedRows.length; index += 1) {
      if (occupiedRows[index] > 0) occupiedRows[index] -= 1;
    }
  }

  return maxColumns;
}

export function normalizeEditorHtml(html: string): string {
  // Default paragraph alignment adds a style attribute even to a cleared field.
  if (!html || /^<p(?:\s[^>]*)?><\/p>$/i.test(html)) return "";
  if (!html.includes("<table")) return html;

  // Normalize table column widths to proportional percentages so they remain
  // responsive, consistent, and don't warp when toggling the preview pane.
  return html.replace(/<table\b([^>]*)>([\s\S]*?)<\/table>/gi, (match, tblAttrs, tblInner) => {
    const nCols = getLogicalColumnCount(tblInner);
    if (nCols <= 0) return match;
    const firstTrMatch = tblInner.match(/<tr\b[^>]*>([\s\S]*?)<\/tr>/i);

    const colgroupMatch = tblInner.match(/<colgroup[^>]*>([\s\S]*?)<\/colgroup>/i);
    const explicitWidths: (number | null)[] = new Array(nCols).fill(null);
    let explicitCount = 0;
    let totalExplicit = 0;

    if (colgroupMatch) {
      const colRegex = /<col\b([^>]*)>/gi;
      let colM: RegExpExecArray | null;
      let colIdx = 0;
      while ((colM = colRegex.exec(colgroupMatch[1])) !== null && colIdx < nCols) {
        const attrs = colM[1];
        const hasOnlyMinWidth = /min-width/i.test(attrs) && !/(?:^|[;\s"'])width:\s*[0-9.]+/i.test(attrs);
        const styleWidthM = attrs.match(/(?:^|[;\s"'])width:\s*([0-9.]+)(px|%|pt)?/i);
        const widthAttrM = attrs.match(/\bwidth=["']([0-9.]+)(px|%|pt)?["']/i);
        if (!hasOnlyMinWidth && styleWidthM) {
          const w = parseFloat(styleWidthM[1]);
          if (!isNaN(w) && w > 0) {
            explicitWidths[colIdx] = w;
            explicitCount++;
            totalExplicit += w;
          }
        } else if (widthAttrM) {
          const w = parseFloat(widthAttrM[1]);
          if (!isNaN(w) && w > 0) {
            explicitWidths[colIdx] = w;
            explicitCount++;
            totalExplicit += w;
          }
        }
        colIdx++;
      }
    }

    if (explicitCount === 0) {
      let cIdx = 0;
      const tdAttrRegex = /<t[dh]\b([^>]*)>/gi;
      let tdM: RegExpExecArray | null;
      while ((tdM = tdAttrRegex.exec(firstTrMatch[1])) !== null && cIdx < nCols) {
        const attrs = tdM[1];
        const colwidthM = attrs.match(/colwidth=["']([0-9,]+)["']/i);
        if (colwidthM) {
          const colspan = readTableSpan(attrs, "colspan");
          const widths = colwidthM[1].split(",").map(Number);
          const widthPerColumn = widths.length === colspan
            ? widths
            : Array.from({ length: colspan }, () => widths[0] / colspan);
          for (let offset = 0; offset < colspan && cIdx + offset < nCols; offset++) {
            const w = widthPerColumn[offset];
            if (!isNaN(w) && w > 0) {
              explicitWidths[cIdx + offset] = w;
              explicitCount++;
              totalExplicit += w;
            }
          }
          cIdx += colspan;
        } else {
          cIdx += readTableSpan(attrs, "colspan");
        }
      }
    }

    let colPercentages: number[] = [];
    if (explicitCount === 0) {
      const equalPct = Math.floor(100 / nCols);
      for (let c = 0; c < nCols; c++) {
        colPercentages.push(c === nCols - 1 ? 100 - equalPct * (nCols - 1) : equalPct);
      }
    } else if (explicitCount === nCols) {
      colPercentages = toPercentages(explicitWidths.map((w) => w ?? 0), totalExplicit);
    } else {
      const unconstrainedCount = nCols - explicitCount;
      const baseEditorWidth = Math.max(700, totalExplicit + unconstrainedCount * 150);
      const remainingWidth = Math.max(unconstrainedCount * 80, baseEditorWidth - totalExplicit);
      const flexColWidth = remainingWidth / unconstrainedCount;
      const finalWidths = explicitWidths.map((w) => (w !== null ? w : flexColWidth));
      const totalW = finalWidths.reduce((sum, w) => sum + w, 0);
      colPercentages = toPercentages(finalWidths, totalW);
    }

    const newCols = colPercentages.map((pct) => `<col style="width: ${pct}%;">`).join("");
    const newColgroup = `<colgroup>${newCols}</colgroup>`;

    let newInner = tblInner;
    if (colgroupMatch) {
      newInner = newInner.replace(/<colgroup[^>]*>[\s\S]*?<\/colgroup>/i, newColgroup);
    } else {
      newInner = newColgroup + newInner;
    }

    const cleanTblAttrs = tblAttrs.replace(/style=["'][^"']*min-width:[^"']*["']/i, "").trim();
    return `<table ${cleanTblAttrs}>${newInner}</table>`;
  });
}
