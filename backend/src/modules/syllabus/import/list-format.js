"use strict";

function romanValue(text) {
  const values = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  const letters = text.toUpperCase();
  if (!/^(?=.)M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(letters)) return null;
  return [...letters].reduce((sum, letter, index) => sum + (values[letter] < (values[letters[index + 1]] || 0) ? -values[letter] : values[letter]), 0);
}

function markers(text) {
  const bullet = text.match(/^([ \t]*)([•\uf0b7◦▪✓–-])\s+(?=\S)/);
  if (bullet) return [{ kind: "bullet", style: bullet[2] === "✓" ? "check" : /[–-]/.test(bullet[2]) ? "dash" : "disc", start: 1, markerLength: bullet[0].length, level: Math.min(8, bullet[1].replace(/\t/g, "  ").length / 2 | 0) }];
  const match = text.match(/^([ \t]*)(?:\((\d{1,3}|[A-Za-z]{1,8})\)|(\d{1,3}(?:\.\d{1,3})*|[A-Za-z]{1,8})[.)])\s+(?=\S)/);
  if (!match) return [];
  const token = match[2] || match[3];
  const base = { kind: "ordered", markerLength: match[0].length, level: Math.min(8, match[1].replace(/\t/g, "  ").length / 2 | 0) };
  if (/^\d/.test(token)) {
    const parts = token.split(".");
    return [{ ...base, style: parts.length > 1 ? "outline" : "decimal", start: Number(parts.at(-1)), level: Math.max(base.level, parts.length - 1) }];
  }
  const lower = token === token.toLowerCase();
  const options = [];
  const roman = romanValue(token);
  if (roman !== null) options.push({ ...base, style: lower ? "roman-lower" : "roman-upper", start: roman });
  if (token.length === 1) options.push({ ...base, style: lower ? "alpha-lower" : "alpha-upper", start: token.toUpperCase().charCodeAt(0) - 64 });
  return options;
}

function detectListMarker(text) {
  return markers(String(text ?? ""))[0] ?? null;
}

/** Infer typed lists only from consecutive sibling markers, never a lone number. */
function normalizeListParagraphs(paragraphs, { splitLines = true } = {}) {
  const split = paragraphs.flatMap((paragraph) => {
    const text = (paragraph.runs || []).map((run) => String(run.text ?? "")).join("");
    if (!splitLines || paragraph.list || text.split(/\r\n|\r|\n/).filter((line) => markers(line).length).length < 2) return [paragraph];
    const parts = [{ ...paragraph, runs: [] }];
    for (const run of paragraph.runs || []) {
      const lines = String(run.text ?? "").split(/\r\n|\r|\n/);
      lines.forEach((text, index) => {
        if (index) parts.push({ ...paragraph, list: undefined, runs: [] });
        if (text) parts.at(-1).runs.push({ ...run, text });
      });
    }
    const joined = [];
    for (const part of parts) {
      const partText = part.runs.map((run) => run.text).join("");
      const previous = joined.at(-1);
      if (partText.trim() && !markers(partText).length && previous && markers(previous.runs.map((run) => run.text).join("")).length) {
        previous.runs.push({ text: "\n" }, ...part.runs);
      } else joined.push(part);
    }
    return joined;
  });
  const options = split.map((paragraph) => paragraph.list ? [] : markers(paragraph.runs.map((run) => run.text).join("")));
  return split.map((paragraph, index) => {
    if (paragraph.list) return paragraph;
    const list = options[index].find((candidate) => [-1, 1].some((direction) => {
      for (let next = index + direction; next >= 0 && next < split.length; next += direction) {
        if (!options[next].length) return false;
        if (options[next].every((entry) => entry.level > candidate.level)) continue;
        return options[next].some((entry) => entry.level === candidate.level && entry.kind === candidate.kind && entry.style === candidate.style &&
          (candidate.kind === "bullet" || entry.start === candidate.start + direction));
      }
      return false;
    }));
    return list ? { ...paragraph, list } : paragraph;
  });
}

function stripListMarker(runs, length) {
  let remaining = length;
  return runs.map((run) => {
    const text = String(run.text ?? "");
    const remove = Math.min(remaining, text.length);
    remaining -= remove;
    return { ...run, text: text.slice(remove) };
  }).filter((run) => run.text);
}

/** Build nested list nodes without inventing empty ancestor items. */
function renderListParagraphs(paragraphs, renderParagraph) {
  const roots = [];
  const stack = [];
  let baseLevel = 0;
  for (const paragraph of paragraphs) {
    if (!paragraph.list) {
      roots.push({ paragraph });
      stack.length = 0;
      continue;
    }
    const list = paragraph.list;
    if (!stack.length) baseLevel = list.level || 0;
    const level = Math.min(Math.max(0, (list.level || 0) - baseLevel), stack.length);
    stack.length = Math.min(stack.length, level + 1);
    const parent = level > 0 ? stack[level - 1].items.at(-1).children : roots;
    const parentIndent = level > 0 ? stack[level - 1].sourceIndent ?? 0 : 0;
    const sourceIndent = list.indentLeft;
    const indentLeft = Number.isFinite(sourceIndent) ? sourceIndent - parentIndent : undefined;
    const hanging = Number.isFinite(list.hanging) ? list.hanging : 0;
    let current = stack[level];
    const style = list.style || ({ lowerLetter: "alpha-lower", upperLetter: "alpha-upper", lowerRoman: "roman-lower", upperRoman: "roman-upper" }[list.format]) || (list.kind === "bullet" ? "disc" : "decimal");
    if (!current || current.kind !== list.kind || current.style !== style || current.indentLeft !== indentLeft || current.hanging !== hanging || current.trailingDot !== list.trailingDot ||
      (list.kind === "ordered" && list.start !== current.start + current.items.length)) {
      current = { kind: list.kind, style, start: list.start || 1, sourceIndent, indentLeft, hanging, trailingDot: list.trailingDot, items: [] };
      parent.push(current);
      stack[level] = current;
    }
    current.items.push({ paragraph, children: [] });
  }
  function render(nodes) {
    return nodes.map((node) => {
      if (node.paragraph) return renderParagraph(node.paragraph);
      const tag = node.kind === "bullet" ? "ul" : "ol";
      const start = tag === "ol" ? ` start="${node.start}"` : "";
      const spacing = Number.isFinite(node.indentLeft)
        ? ` data-list-indent="${node.indentLeft}" data-list-hanging="${node.hanging}" style="--list-indent:${node.indentLeft}pt;--list-hanging:${node.hanging}pt"` : "";
      const punctuation = node.trailingDot === false ? ' data-list-trailing-dot="false"' : "";
      return `<${tag}${start} data-list-style="${node.style}"${spacing}${punctuation}>${node.items.map((item) => `<li>${renderParagraph(item.paragraph)}${render(item.children)}</li>`).join("")}</${tag}>`;
    }).join("");
  }
  return render(roots);
}

module.exports = { detectListMarker, normalizeListParagraphs, stripListMarker, renderListParagraphs };
