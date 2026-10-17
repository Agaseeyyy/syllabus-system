import { defaultTreeAdapter, html, parseFragment, serialize, type DefaultTreeAdapterMap } from "parse5";

export const COURSE_GRADING_RULES = {
  LAB: { classStanding: 40, examination: 30, project: 30 },
  NON_LAB: { classStanding: 50, examination: 30, project: 20 },
} as const;

export type CourseGradingType = keyof typeof COURSE_GRADING_RULES;

export type GradingColumnRole = "percentage" | "category" | "criteria" | "description";
export type GradingRowBinding = keyof typeof COURSE_GRADING_RULES.LAB | "total" | "template";

export const GRADING_ROW_LABELS = {
  classStanding: "Class Standing",
  examination: "Examination",
  project: "Project",
  total: "TOTAL",
} as const;

const BLOCK_ELEMENTS = new Set(["blockquote", "div", "li", "ol", "p", "table", "ul"]);

type HtmlNode = DefaultTreeAdapterMap["node"];
type HtmlParent = DefaultTreeAdapterMap["parentNode"];
type HtmlElement = DefaultTreeAdapterMap["element"];

function isElement(node: HtmlNode): node is HtmlElement {
  return "tagName" in node;
}

function getText(node: HtmlNode): string {
  if ("value" in node) return node.value;
  if ("childNodes" in node) return node.childNodes.map(getText).join("");
  return "";
}

function isWordCharacter(value: string | undefined): boolean {
  return value !== undefined && (value.toLocaleLowerCase() !== value.toLocaleUpperCase() ||
    value >= "0" && value <= "9" || value === "_");
}

function leadingCategoryLength(value: string): number {
  let end = 0;
  while (value[end]?.trim() === "") end++;

  const category = Object.values(GRADING_ROW_LABELS).find(label => {
    const candidate = value.slice(end, end + label.length);
    const following = value[end + label.length];
    return candidate.toLocaleLowerCase() === label.toLocaleLowerCase() && !isWordCharacter(following);
  });
  if (!category) return end;

  end += category.length;
  while (value[end]?.trim() === "") end++;
  if (value[end] === ":" || value[end] === "-" || value[end] === "–") {
    end++;
    while (value[end]?.trim() === "") end++;
  }
  return end;
}

function removeTextPrefix(parent: HtmlParent, length: number): number {
  let remaining = length;
  for (const child of [...parent.childNodes]) {
    if ("value" in child) {
      const removed = Math.min(remaining, child.value.length);
      child.value = child.value.slice(removed);
      remaining -= removed;
      if (!child.value) defaultTreeAdapter.detachNode(child);
    } else if ("childNodes" in child) {
      remaining = removeTextPrefix(child, remaining);
      if (isElement(child) && child.childNodes.length === 0 && ["b", "strong"].includes(child.tagName)) {
        defaultTreeAdapter.detachNode(child);
      }
    }
    if (remaining === 0) return 0;
  }
  return remaining;
}

function unwrapLeadingCategoryBold(parent: HtmlParent): void {
  for (const child of parent.childNodes) {
    if ("value" in child) {
      if (child.value.trim() !== "") return;
      continue;
    }
    if (child.nodeName === "#comment") continue;
    if (isElement(child) && (child.tagName === "b" || child.tagName === "strong")) {
      const text = getText(child);
      const whitespaceLength = text.length - text.trimStart().length;
      const prefixLength = leadingCategoryLength(text);
      if (prefixLength > whitespaceLength && prefixLength < text.length && child.parentNode) {
        const wrapperParent = child.parentNode;
        for (const grandchild of [...child.childNodes]) {
          defaultTreeAdapter.detachNode(grandchild);
          defaultTreeAdapter.insertBefore(wrapperParent, grandchild, child);
        }
        defaultTreeAdapter.detachNode(child);
      }
      return;
    }
    if ("childNodes" in child) {
      unwrapLeadingCategoryBold(child);
      return;
    }
  }
}

function trimTrailingTextValue(parent: HtmlParent): boolean {
  for (const child of [...parent.childNodes].reverse()) {
    if ("value" in child) {
      child.value = child.value.trimEnd();
      if (child.value) return true;
      defaultTreeAdapter.detachNode(child);
    } else if ("childNodes" in child && trimTrailingTextValue(child)) {
      return true;
    }
  }
  return false;
}

function removeDescriptionChildren(parent: HtmlParent): void {
  for (const child of [...parent.childNodes]) {
    defaultTreeAdapter.detachNode(child);
  }
}

function isWrappedInParentheses(value: string): boolean {
  const text = value.trim();
  if (text[0] !== "(" || text[text.length - 1] !== ")") return false;
  let depth = 0;
  for (let index = 0; index < text.length; index++) {
    if (text[index] === "(") depth++;
    if (text[index] === ")") {
      depth--;
      if (depth === 0 && index !== text.length - 1) return false;
      if (depth < 0) return false;
    }
  }
  return depth === 0;
}

function findSimpleHtmlContainer(root: HtmlParent): HtmlParent | undefined {
  const meaningful = root.childNodes.filter(node => {
    if ("value" in node) return node.value.trim() !== "";
    return node.nodeName !== "#comment";
  });
  const blocks = meaningful.filter(node => isElement(node) && BLOCK_ELEMENTS.has(node.tagName));
  if (blocks.length === 0) return root;
  if (meaningful.length === 1 && isElement(meaningful[0]) && meaningful[0].tagName === "p") return meaningful[0];
  return undefined;
}

function addBoldLabel(parent: HtmlParent, label: string, hasDescription: boolean, descriptionWrapped: boolean): void {
  const first = parent.childNodes[0];
  const strong = defaultTreeAdapter.createElement("strong", html.NS.HTML, []);
  defaultTreeAdapter.appendChild(strong, defaultTreeAdapter.createTextNode(label));
  if (first) {
    defaultTreeAdapter.insertBefore(parent, strong, first);
    defaultTreeAdapter.insertBefore(parent, defaultTreeAdapter.createTextNode(descriptionWrapped ? " " : " ("), first);
  } else {
    defaultTreeAdapter.appendChild(parent, strong);
  }
  if (hasDescription && !descriptionWrapped) defaultTreeAdapter.appendChild(parent, defaultTreeAdapter.createTextNode(")"));
}

/**
 * Applies the saved grading row label to criteria content while keeping its
 * description markup. Recognized row bindings always produce bold labels.
 */
export function formatGradingCriteria(value: string, binding: string): string {
  const label = Object.hasOwn(GRADING_ROW_LABELS, binding)
    ? GRADING_ROW_LABELS[binding as keyof typeof GRADING_ROW_LABELS]
    : undefined;
  if (!label || binding === "template") return value;

  const root = parseFragment(value);
  if (binding === "total") {
    const container = findSimpleHtmlContainer(root);
    if (!container) return `<strong>${label}</strong>`;
    removeDescriptionChildren(container);
    addBoldLabel(container, label, false, false);
    return serialize(root);
  }

  const plainText = getText(root);
  const prefixLength = leadingCategoryLength(plainText);
  const container = findSimpleHtmlContainer(root);
  if (!container) return value;
  unwrapLeadingCategoryBold(container);
  removeTextPrefix(root, prefixLength);
  trimTrailingTextValue(container);
  const descriptionText = getText(container).trim();
  const hasDescription = descriptionText !== "" && descriptionText !== "()";
  if (!hasDescription) removeDescriptionChildren(container);
  const descriptionWrapped = isWrappedInParentheses(getText(container));
  addBoldLabel(container, label, hasDescription, descriptionWrapped);
  return serialize(root);
}

// Keep the author's formula and markup. Only coefficients beside recognized
// components become tokens; ambiguous formulas require a staff correction.
export function createGradingComputationTemplate(content: string): string {
  return content.replace(
    /((?:class\s+standing|(?:midterm\s+|final\s+)?exam(?:ination)?|project)(?:\s|<[^>]*>)*\((?:\s|<[^>]*>)*)(\d+(?:\.\d+)?)(\s*%?)/gi,
    (_match, prefix: string, number: string, suffix: string) => {
      const label = prefix.replace(/<[^>]*>/g, " ").toLowerCase();
      const key = label.includes("class") ? "classStanding" : label.includes("exam") ? "examination" : "project";
      const percent = suffix.includes("%") || Number(number) > 1;
      return `${prefix}{{grading.${key}${percent ? "Percent" : ""}}}${suffix}`;
    },
  );
}

export function fillGradingComputationTemplate(content: string, grading: { classStanding: number; examination: number; project: number }): string {
  return content.replace(/\{\{grading\.(classStanding|examination|project)(Percent)?\}\}/g,
    (_match, key: keyof typeof grading, percent: string | undefined) => percent ? String(grading[key]) : (grading[key] / 100).toFixed(2));
}

export function getGradingColumnRole(field: { binding?: string; label?: string; name: string; semantic?: { role: string; confirmed: boolean } }): GradingColumnRole | undefined {
  const binding = field.semantic?.confirmed ? field.semantic.role : field.binding;
  const explicit = binding?.replace(/^grading_/, "");
  if (explicit && ["percentage", "category", "criteria", "description"].includes(explicit)) {
    return explicit as GradingColumnRole;
  }
  return undefined;
}
