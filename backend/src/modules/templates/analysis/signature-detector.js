const { cleanupLockedText, normalizeName } = require("./naming");

const MAX_LABEL_LENGTH = 40;
const SIGNATURE_LOOKAHEAD = 8;
const MAX_TEXT_LENGTH = 80;
const PERSON_NAME_UPPERCASE_RATIO = 0.65;
const HEADING_UPPERCASE_RATIO = 0.55;

function addSignatureVariables(result, semanticStructure) {
  const sections = semanticStructure.sections ?? [];

  for (let index = 0; index < sections.length - 2; index += 1) {
    const labelSection = sections[index];
    if (labelSection.type !== "paragraph") continue;

    const labels = signatureLabels(labelSection);
    if (labels.length < 2) continue;

    const nameSection = nextParagraphSection(sections, index + 1);
    const roleSection = nameSection
      ? nextParagraphSection(
          sections,
          sections.findIndex(
            (section) => section.blockId === nameSection.blockId,
          ) + 1,
        )
      : null;

    if (!nameSection || !roleSection) continue;
    if (!hasEnoughClusters(nameSection, labels.length)) continue;
    if (!hasEnoughClusters(roleSection, labels.length)) continue;

    const sourceBlocks = new Set([nameSection.blockId, roleSection.blockId]);
    result.variables = (result.variables ?? []).filter(
      (variable) => !sourceBlocks.has(variable.source?.blockId),
    );

    const lockedByName = new Map(
      (result.lockedFields ?? []).map((field) => [field.name, field]),
    );
    const nameSpans = clusterSpans(nameSection, labels.length);
    const roleSpans = clusterSpans(roleSection, labels.length);

    labels.forEach((label, clusterIndex) => {
      const baseName = normalizeName(label);
      const isPrepared = /prepared/i.test(label);
      const nameField = `${baseName}_name`;
      const titleField = `${baseName}_title`;
      const nameSpan = nameSpans[clusterIndex] ?? {
        start: clusterIndex,
        end: clusterIndex,
      };
      const roleSpan = roleSpans[clusterIndex] ?? {
        start: clusterIndex,
        end: clusterIndex,
      };

      result.variables.push({
        name: nameField,
        label: `${label} Name`,
        locked: true,
        binding: isPrepared ? "course.instructors.names" : "locked_value",
        source: {
          blockId: nameSection.blockId,
          clusterIndex: nameSpan.start,
          clusterEndIndex: nameSpan.end,
        },
        reason: "Detected a signature name slot in a tab-aligned signature block.",
      });

      result.variables.push({
        name: titleField,
        label: `${label} Title`,
        locked: true,
        binding: isPrepared ? "course.instructors.titles" : "locked_value",
        source: {
          blockId: roleSection.blockId,
          clusterIndex: roleSpan.start,
          clusterEndIndex: roleSpan.end,
        },
        reason: "Detected a signature title/role slot in a tab-aligned signature block.",
      });

      const nameValue = textClusterSpan(nameSection, nameSpan);
      const titleValue = textClusterSpan(roleSection, roleSpan);
      if (nameValue) {
        lockedByName.set(nameField, { name: nameField, value: nameValue });
      }
      if (titleValue) {
        lockedByName.set(titleField, { name: titleField, value: titleValue });
      }
    });

    result.lockedFields = Array.from(lockedByName.values());
    result.removeBlocks = [
      ...(result.removeBlocks ?? []),
      ...signatureContinuationBlocks(sections, nameSection, roleSection),
    ];
    return;
  }
}

function signatureLabels(section) {
  const clusters = Array.isArray(section.textClusters)
    ? section.textClusters
    : [];
  if (clusters.length >= 2) {
    const labels = clusters
      .map((cluster) => String(cluster ?? "").replace(/:$/, "").trim())
      .filter((cluster) => cluster.length > 0 && cluster.length <= MAX_LABEL_LENGTH);
    if (
      labels.length >= 2 &&
      labels.some((label) => /prepared|review|approved/i.test(label))
    ) {
      return labels;
    }
  }

  const matches =
    String(section.fullText ?? section.text ?? "").match(/[^:]+:/g) ?? [];
  const labels = matches
    .map((match) => match.replace(/:$/, "").trim())
    .filter((label) => label.length > 0 && label.length <= MAX_LABEL_LENGTH);
  return labels.length >= 2 ? labels : [];
}

function nextParagraphSection(sections, startIndex) {
  return sections
    .slice(Math.max(0, startIndex))
    .find(
      (section) =>
        section.type === "paragraph" &&
        cleanupLockedText(section.fullText ?? section.text),
    );
}

function hasEnoughClusters(section, expectedCount) {
  return (section.textClusters?.length ?? 0) >= expectedCount;
}

function clusterSpans(section, expectedCount) {
  const clusters = textClusters(section);
  if (clusters.length <= expectedCount) {
    return clusters.map((_, index) => ({ start: index, end: index }));
  }

  return Array.from({ length: expectedCount }, (_, index) => {
    if (index === 0) return { start: 0, end: 0 };
    if (index === expectedCount - 1) {
      return { start: clusters.length - 1, end: clusters.length - 1 };
    }

    const extra = clusters.length - expectedCount;
    const start = index;
    return { start, end: start + extra };
  });
}

function textClusterSpan(section, span) {
  return cleanupLockedText(
    textClusters(section)
      .slice(span.start, span.end + 1)
      .join(" "),
  );
}

function signatureContinuationBlocks(sections, nameSection, roleSection) {
  const roleIndex = sections.findIndex(
    (section) => section.blockId === roleSection.blockId,
  );
  const blocks = [];

  for (
    let index = roleIndex + 1;
    index < Math.min(sections.length, roleIndex + SIGNATURE_LOOKAHEAD);
    index += 1
  ) {
    const section = sections[index];
    const text = cleanupLockedText(section?.fullText ?? section?.text);
    if (!text) continue;
    if (looksLikeHeading(text)) break;
    if (/effectivity date|rev\.|page \d+/i.test(text)) continue;
    if (textClusters(section).length > 1) break;
    if (looksLikePersonName(text) || looksLikeRoleTitle(text)) {
      blocks.push(section.blockId);
      continue;
    }
    if (blocks.length > 0) break;
  }

  return blocks.filter(
    (blockId) => blockId !== nameSection.blockId && blockId !== roleSection.blockId,
  );
}

function textClusters(section) {
  return Array.isArray(section?.textClusters) ? section.textClusters : [];
}

function looksLikePersonName(text) {
  const letters = text.replace(/[^a-zA-Z]/g, "");
  if (!letters || text.length > MAX_TEXT_LENGTH) return false;
  const uppercase = text.replace(/[^A-Z]/g, "").length;
  return uppercase / letters.length > PERSON_NAME_UPPERCASE_RATIO && /[A-Z]{2,}/.test(text);
}

function looksLikeRoleTitle(text) {
  return (
    text.length <= MAX_TEXT_LENGTH &&
    /instructor|chair|dean|director|coordinator|professor|faculty|head/i.test(
      text,
    )
  );
}

function looksLikeHeading(text) {
  if (text.length > MAX_TEXT_LENGTH || /[.!?]$/.test(text)) return false;
  const letters = text.replace(/[^a-zA-Z]/g, "");
  if (!letters) return false;
  const uppercase = text.replace(/[^A-Z]/g, "").length;
  return uppercase / letters.length > HEADING_UPPERCASE_RATIO || /^[A-Z][\w\s/&-]+$/.test(text);
}

module.exports = {
  addSignatureVariables,
};
