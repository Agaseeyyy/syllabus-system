function extractDominantRPr(xml) {
  if (!xml) return "";

  const runRPrMatches = [...xml.matchAll(/<w:rPr\b[^>]*>([\s\S]*?)<\/w:rPr>/g)];
  for (const match of runRPrMatches) {
    if (match[0] && !/w:val="ff0000"/i.test(match[0]) && (match[0].includes("w:rFonts") || match[0].includes("w:sz"))) {
      return match[0];
    }
  }
  for (const match of runRPrMatches) {
    if (match[0] && !/w:val="ff0000"/i.test(match[0])) {
      return match[0];
    }
  }
  if (runRPrMatches.length > 0 && runRPrMatches[0][0]) {
    return runRPrMatches[0][0].replace(/<w:color\b[^>]*w:val="ff0000"[^>]*\/>/gi, "");
  }

  const pPrRPrMatch = xml.match(/<w:pPr\b[\s\S]*?(<w:rPr\b[^>]*>[\s\S]*?<\/w:rPr>)[\s\S]*?<\/w:pPr>/);
  if (pPrRPrMatch && pPrRPrMatch[1]) {
    return pPrRPrMatch[1].replace(/<w:color\b[^>]*w:val="ff0000"[^>]*\/>/gi, "");
  }

  return "";
}

function hasMixedBoldRuns(xml) {
  if (!xml) return false;
  const runMatches = [...xml.matchAll(/<w:r\b[\s\S]*?<\/w:r>/g)];
  if (runMatches.length <= 1) return false;

  const runDetails = runMatches.map((m) => {
    const textMatch = m[0].match(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/);
    const text = (textMatch ? textMatch[1] : "").trim();
    const isBold = /<w:b\b/i.test(m[0]);
    return { text, isBold };
  });

  const nonEmptyRuns = runDetails.filter((r) => r.text.length > 0);
  const hasBold = nonEmptyRuns.some((r) => r.isBold);
  const hasNonBold = nonEmptyRuns.some((r) => !r.isBold);

  return hasBold && hasNonBold;
}

function stripBoldFromXml(xml) {
  if (!xml) return xml;
  return xml
    .replace(/<w:b\b[^>]*\/?>/gi, "")
    .replace(/<w:bCs\b[^>]*\/?>/gi, "");
}

function replaceTextRuns(xml, value, options = {}) {
  const isMixedBold = hasMixedBoldRuns(xml);
  // Loop/condition tags ({#loop[loopOver:"row"]}…) are template directives,
  // not user content, so their option quotes must not be XML-escaped (an
  // escaped &quot; breaks easy-template-x tag-option parsing).
  const tag = options.escape === false ? String(value) : escapeXml(value);
  const matches = [...xml.matchAll(/<w:t\b([^>]*)>([\s\S]*?)<\/w:t>/g)];
  if (matches.length > 0) {
    if (options.preserveLabel) {
      const preserved = replaceValueAfterLabel(xml, matches, tag);
      if (preserved) return preserved;
    }

    let target = 0;
    for (let index = 0; index < matches.length; index += 1) {
      if (String(matches[index][2] ?? "").trim().length > 0) {
        target = index;
        break;
      }
    }

    let result = xml;
    for (let index = matches.length - 1; index >= 0; index -= 1) {
      const match = matches[index];
      const start = match.index ?? -1;
      if (start < 0) continue;

      const text = index === target ? tag : "";
      const replacement = `<w:t${withPreserveSpace(match[1])}>${text}</w:t>`;
      result = `${result.slice(0, start)}${replacement}${result.slice(start + match[0].length)}`;
    }

    return isMixedBold ? stripBoldFromXml(result) : result;
  }

  const rPr = extractDominantRPr(xml);
  const run = `<w:r>${isMixedBold ? stripBoldFromXml(rPr) : rPr}<w:t xml:space="preserve">${tag}</w:t></w:r>`;
  if (xml.includes("</w:p>")) {
    const res = xml.replace("</w:p>", `${run}</w:p>`);
    return isMixedBold ? stripBoldFromXml(res) : res;
  }

  return isMixedBold ? stripBoldFromXml(xml) : xml;
}

function replaceValueAfterLabel(xml, matches, tag) {
  const text = matches.map((match) => String(match[2] ?? "")).join("");
  const prefixEnd = labelPrefixEnd(text);
  if (prefixEnd === -1) return null;

  const segments = matches.map(() => "");
  let consumed = 0;
  let target = matches.length - 1;

  for (let index = 0; index < matches.length; index += 1) {
    const runText = String(matches[index][2] ?? "");
    const runStart = consumed;
    const runEnd = runStart + runText.length;

    if (runStart < prefixEnd) {
      segments[index] = runText.slice(0, Math.max(0, prefixEnd - runStart));
    }

    if (runStart <= prefixEnd && prefixEnd <= runEnd) {
      target = index;
    }

    consumed = runEnd;
  }

  segments[target] = `${segments[target] ?? ""}${tag}`;

  let result = xml;
  for (let index = matches.length - 1; index >= 0; index -= 1) {
    const match = matches[index];
    const start = match.index ?? -1;
    if (start < 0) continue;

    const replacement = `<w:t${withPreserveSpace(match[1])}>${segments[index]}</w:t>`;
    result = `${result.slice(0, start)}${replacement}${result.slice(start + match[0].length)}`;
  }

  // Ensure that any run containing the inserted variable tag has bold stripped
  // so the user-filled value is regular weight while the preserved label stays bold.
  result = result.replace(/(<w:r\b[\s\S]*?<\/w:r>)/g, (runXml) => {
    if (/\{[a-zA-Z0-9_]+\}/.test(runXml)) {
      return runXml
        .replace(/<w:b\b[^>]*\/?>/gi, "")
        .replace(/<w:bCs\b[^>]*\/?>/gi, "");
    }
    return runXml;
  });

  return result;
}

function replaceTextClusters(xml, values) {
  const clusters = textClusters(xml);

  if (clusters.length < values.length) {
    return replaceTextRuns(xml, values.join(" "));
  }

  const replacements = new Map();
  for (let index = 0; index < values.length; index += 1) {
    const cluster = clusters[index].filter((token) => token.type === "text");
    const target = cluster.find((token) => token.text.trim()) ?? cluster[0];
    if (!target) continue;

    for (const token of cluster) {
      replacements.set(token.index, {
        token,
        value: token === target ? values[index] : "",
      });
    }
  }

  let result = xml;
  const ordered = [...replacements.values()].sort(
    (a, b) => b.token.start - a.token.start,
  );

  for (const { token, value } of ordered) {
    const replacement = `<w:t${withPreserveSpace(token.attrs)}>${escapeXml(value)}</w:t>`;
    result = `${result.slice(0, token.start)}${replacement}${result.slice(token.end)}`;
  }

  return result;
}

function replaceTextClusterAt(xml, clusterIndex, clusterEndIndex, value) {
  const clusters = textClusters(xml);
  const endIndex = Number.isInteger(clusterEndIndex)
    ? clusterEndIndex
    : clusterIndex;
  const selectedClusters = clusters.slice(clusterIndex, endIndex + 1);
  if (selectedClusters.length === 0) return replaceTextRuns(xml, value);

  const textTokens = selectedClusters.flatMap((cluster) =>
    cluster.filter((token) => token.type === "text"),
  );
  const target = textTokens.find((token) => token.text.trim()) ?? textTokens[0];
  if (!target) return xml;

  let result = xml;
  for (const token of [...textTokens].sort((a, b) => b.start - a.start)) {
    const replacement = `<w:t${withPreserveSpace(token.attrs)}>${escapeXml(token === target ? value : "")}</w:t>`;
    result = `${result.slice(0, token.start)}${replacement}${result.slice(token.end)}`;
  }

  return result;
}

function replaceTextClusterValues(xml, variables) {
  const clusters = textClusters(xml);
  const tokenValues = new Map();

  for (const variable of variables) {
    const startIndex = variable.source.clusterIndex;
    const endIndex = Number.isInteger(variable.source.clusterEndIndex)
      ? variable.source.clusterEndIndex
      : startIndex;
    const selectedClusters = clusters.slice(startIndex, endIndex + 1);
    const textTokens = selectedClusters.flatMap((cluster) =>
      cluster.filter((token) => token.type === "text"),
    );
    const target = textTokens.find((token) => token.text.trim()) ?? textTokens[0];
    if (!target) continue;

    for (const token of textTokens) {
      tokenValues.set(token, token === target ? `{${variable.name}}` : "");
    }
  }

  let result = xml;
  for (const [token, value] of [...tokenValues.entries()].sort(
    ([a], [b]) => b.start - a.start,
  )) {
    const replacement = `<w:t${withPreserveSpace(token.attrs)}>${escapeXml(value)}</w:t>`;
    result = `${result.slice(0, token.start)}${replacement}${result.slice(token.end)}`;
  }

  return result;
}

function textClusters(xml) {
  const tokens = textAndTabTokens(xml);
  const clusters = [];
  let current = [];

  for (const token of tokens) {
    if (token.type === "tab") {
      if (clusterHasText(current)) {
        clusters.push(current);
        current = [];
      }
      continue;
    }

    current.push(token);
  }

  if (clusterHasText(current)) {
    clusters.push(current);
  }

  return clusters;
}

function textAndTabTokens(xml) {
  const tokens = [];
  const regex = /<w:t\b([^>]*)>([\s\S]*?)<\/w:t>|<w:tab\s*\/>/g;
  let match;
  let index = 0;

  while ((match = regex.exec(xml)) !== null) {
    if (match[0].startsWith("<w:tab")) {
      tokens.push({
        type: "tab",
        start: match.index,
        end: match.index + match[0].length,
      });
      continue;
    }

    tokens.push({
      type: "text",
      index,
      start: match.index,
      end: match.index + match[0].length,
      attrs: match[1],
      text: unescapeXml(match[2] ?? ""),
    });
    index += 1;
  }

  return tokens;
}

function clusterHasText(cluster) {
  return cluster.some((token) => token.type === "text" && token.text.trim());
}

/**
 * Removes paragraphs that have no visible text left after tag replacement.
 * Word renders empty paragraph shells as blank lines, which inflates cell
 * heights and misaligns tables (e.g. signature blocks), so they are dropped.
 * Also strips list numbering from paragraphs that only carry loop tags so
 * "{#classroom_policies}" does not render as "1. {#classroom_policies}".
 */
function removeEmptyParagraphs(xml) {
  return xml.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g, (paragraph) => {
    const textContent = paragraph.replace(/<w:tab\s*\/>/g, "\t");
    const texts = [...textContent.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)];
    const visibleText = texts
      .map((match) => match[1])
      .join("")
      .trim();

    if (visibleText.length === 0) {
      return "";
    }

    let result = paragraph;
    result = result.replace(/<w:ind\b[^/]*\/>\s*/g, "");
    result = stripLoopTagNumPr(result);
    return result;
  });
}

// Strip inherited Word list numbering (numPr) from loop control tags.
function stripLoopTagNumPr(paragraph) {
  const texts = [...paragraph.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)];
  const visibleText = texts.map((m) => m[1] ?? "").join("").trim();
  const isLoopTagOnly = /^\{[#/]|^\{show_|^\{\/show_/.test(visibleText);
  if (!isLoopTagOnly) return paragraph;
  return paragraph.replace(/<w:numPr>[\s\S]*?<\/w:numPr>\s*/g, "");
}

function labelPrefixEnd(text) {
  const separator = text.indexOf(":");
  if (separator === -1) return -1;

  // A real label prefix is short and contains no digits. Values like
  // "Baluis – Tuesday, 8:00 AM" or "ITEC 321: Notes" would otherwise be
  // mistaken for label/value pairs and only partially replaced.
  const prefix = text.slice(0, separator);
  if (prefix.length > 40 || /\d/.test(prefix)) return -1;

  let end = separator + 1;
  while (end < text.length && /\s/.test(text[end])) {
    end += 1;
  }

  return end;
}

function withPreserveSpace(attrs) {
  const withoutSpace = String(attrs ?? "").replace(/\s+xml:space="[^"]*"/g, "");
  return `${withoutSpace} xml:space="preserve"`;
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function unescapeXml(str) {
  return String(str)
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

module.exports = {
  escapeXml,
  extractDominantRPr,
  removeEmptyParagraphs,
  replaceTextClusterAt,
  replaceTextClusters,
  replaceTextClusterValues,
  replaceTextRuns,
  stripBoldFromXml,
};
