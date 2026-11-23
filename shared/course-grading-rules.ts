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

/**
 * True when a criterion's plain text is already enclosed by one outer pair of
 * parentheses. The strict depth scan covers balanced content (including
 * internal parentheses). Some saved criteria carry a cosmetic outer run whose
 * inner text is unbalanced because a literal "(" or ")" is split across inline
 * markup, e.g. `(((<span>(</span>…)))`. The strict scan rejects that, so every
 * resolver pass used to append another pair and keep changing the stored
 * bytes. Recognize such a run as a wrapper when its leading "(" run and
 * trailing ")" run are equal and the only imbalance is an unmatched "(" in the
 * inner content.
 */
function isWrappedInParentheses(value: string): boolean {
  const text = value.trim();
  if (text[0] !== "(" || text[text.length - 1] !== ")") return false;
  let depth = 0;
  let closedEarly = false;
  for (let index = 0; index < text.length; index++) {
    if (text[index] === "(") depth++;
    if (text[index] === ")") {
      depth--;
      if (depth === 0 && index !== text.length - 1) closedEarly = true;
      if (depth < 0) return false;
    }
  }
  if (!closedEarly && depth === 0) return true;
  // The strict scan can only fail here when the run is unbalanced. As long as
  // no inner ")" closed the wrapper before the end, the leading "(" is still
  // an outer wrapper (the missing ")" lives in the inner content), so leave
  // those bytes alone instead of appending another pair.
  return !closedEarly && depth > 0;
}

type OuterParenRun = { first: { value: string }; last: { value: string }; opens: number };

/** Locates the outer "(" / ")" runs of a criteria cell across inline markup. */
function findOuterParenRun(root: HtmlParent): OuterParenRun | null {
  let first: { value: string } | undefined;
  let last: { value: string } | undefined;
  const walk = (node: HtmlNode) => {
    if ("value" in node) {
      if (!first && node.value.trimStart().startsWith("(")) first = node;
      if (node.value.trimEnd().endsWith(")")) last = node;
      return;
    }
    if ("childNodes" in node) for (const child of node.childNodes) walk(child);
  };
  for (const child of root.childNodes) walk(child);
  if (!first || !last) return null;
  const opens = /^\s*(\(+)/.exec(first.value)?.[1].length ?? 0;
  const closes = /(\)+)\s*$/.exec(last.value)?.[1].length ?? 0;
  if (opens < 1 || opens !== closes) return null;
  return { first, last, opens };
}

/** Rewrites the outer paren runs of a parsed tree to exactly `count` pairs. */
function setOuterParenCount(run: OuterParenRun, count: number): void {
  run.first.value = run.first.value.replace(/^(\s*)\(+/, (_m, space: string) => `${space}${"(".repeat(count)}`);
  run.last.value = run.last.value.replace(/\)+(\s*)$/, (_m, space: string) => `${")".repeat(count)}${space}`);
}

/**
 * Rewrites a formatted grading-criteria cell to exactly `count` outer
 * parenthesis pairs, leaving the label, inner text, percentages and markup
 * untouched. Pure reconstruction used by fingerprint replay; it is never part
 * of the resolution or save path.
 */
export function withGradingCriteriaParenthesisCount(value: string, count: number): string {
  if (!Number.isInteger(count) || count < 1) return value;
  const root = parseFragment(value);
  const run = findOuterParenRun(root);
  if (!run) return value;
  setOuterParenCount(run, count);
  return serialize(root);
}

/**
 * Collapses a redundant run of outer parentheses around a criterion's
 * description to a single pair. Intended as an opt-in, one-time cleanup
 * helper; it is not called by the resolver or any save path.
 */
export function normalizeGradingCriteriaParentheses(value: string): string {
  const root = parseFragment(value);
  const run = findOuterParenRun(root);
  if (!run || run.opens < 2) return value;
  setOuterParenCount(run, 1);
  return serialize(root);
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
