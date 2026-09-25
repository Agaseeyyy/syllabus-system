const EMPTY_HTML = "<p></p>";

/** Round widths to integer percentages, correcting the last column so the row sums to exactly 100. */
function toPercentages(widths: number[], total: number): number[] {
  const percentages = widths.map((w) => Math.round((w / total) * 100));
  const sumPct = percentages.reduce((a, b) => a + b, 0);
  if (sumPct !== 100 && percentages.length > 0) {
    percentages[percentages.length - 1] += 100 - sumPct;
  }
  return percentages;
}

export function normalizeEditorHtml(html: string): string {
  if (!html || html === EMPTY_HTML) return "";
  if (!html.includes("<table")) return html;

  // Normalize table column widths to proportional percentages so they remain
  // responsive, consistent, and don't warp when toggling the preview pane.
  return html.replace(/<table\b([^>]*)>([\s\S]*?)<\/table>/gi, (match, tblAttrs, tblInner) => {
    const firstTrMatch = tblInner.match(/<tr[^>]*>([\s\S]*?)<\/tr>/i);
    if (!firstTrMatch) return match;

    const tdMatches = firstTrMatch[1].match(/<t[dh]\b[^>]*>/gi) || [];
    const nCols = tdMatches.length;
    if (nCols <= 0) return match;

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
          const w = parseFloat(colwidthM[1].split(",")[0]);
          if (!isNaN(w) && w > 0) {
            explicitWidths[cIdx] = w;
            explicitCount++;
            totalExplicit += w;
          }
        }
        cIdx++;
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
