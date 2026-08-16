function cleanupLockedText(value) {
  return String(value ?? "")
    .replace(/\{[#/]?[\w]+\}/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function isTemplatePlaceholder(value) {
  return /^\{[#/]?[\w]+\}$/.test(String(value ?? "").trim());
}

function normalizeName(value) {
  return String(value ?? "")
    .trim()
    .replace(/[/(](s|es)[/)]?/gi, "$1")
    .replace(/[’\x27]s\b/gi, "")
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_{2,}/g, "_")
    .toLowerCase();
}

function singularizeName(name) {
  if (name.endsWith("ies")) return `${name.slice(0, -3)}y`;
  if (name.endsWith("ses")) return name.slice(0, -2);
  if (name.endsWith("s") && !name.endsWith("ss")) return name.slice(0, -1);
  return name || "item";
}

function singularizeLabel(label) {
  return singularizeName(normalizeName(label))
    .split("_")
    .map((word) => `${word.slice(0, 1).toUpperCase()}${word.slice(1)}`)
    .join(" ");
}

function uniqueLoopName(result, baseName) {
  const used = new Set((result.loops ?? []).map((loop) => loop.name));
  let name = baseName || "items";
  let index = 2;
  while (used.has(name)) {
    name = `${baseName}_${index}`;
    index += 1;
  }
  return name;
}

function uniqueFieldName(existingNames, baseName) {
  let name = baseName || "field";
  let index = 2;
  while (existingNames.includes(name)) {
    name = `${baseName}_${index}`;
    index += 1;
  }
  return name;
}

module.exports = {
  cleanupLockedText,
  isTemplatePlaceholder,
  normalizeName,
  singularizeName,
  singularizeLabel,
  uniqueLoopName,
  uniqueFieldName,
};
