import { createElement, type ReactNode } from "react";
import { parseFragment, serialize, serializeOuter, type DefaultTreeAdapterMap } from "parse5";
import { comparableAiFieldContent } from "@/modules/syllabus/utils/ai-field-content";
import { AiFieldDiff, FieldText } from "./section-ai-diff-parts";

type Node = DefaultTreeAdapterMap["node"];
const containerTags = ["table", "caption", "colgroup", "col", "thead", "tbody", "tfoot", "tr", "td", "th", "ul", "ol", "li"];

export function richTextTableAttributes(node: DefaultTreeAdapterMap["element"]) {
  const style = node.attrs.find(attr => attr.name === "style")?.value ?? "";
  const width = style.match(/(?:^|;)\s*width\s*:\s*([^;]+)/i)?.[1]?.trim();
  const minWidth = style.match(/(?:^|;)\s*min-width\s*:\s*([^;]+)/i)?.[1]?.trim();
  return {
    className: node.attrs.find(attr => attr.name === "class")?.value,
    colSpan: Number(node.attrs.find(attr => attr.name === "colspan")?.value) || undefined,
    rowSpan: Number(node.attrs.find(attr => attr.name === "rowspan")?.value) || undefined,
    span: Number(node.attrs.find(attr => attr.name === "span")?.value) || undefined,
    style: width || minWidth ? { width, minWidth } : undefined,
  };
}

export function hasShiftedRichTextRows(current: string, suggested: string) {
  function rows(node: Node): string[] {
    if (node.nodeName === "tr") return [comparableAiFieldContent(serializeOuter(node))];
    return "childNodes" in node ? node.childNodes.flatMap(rows) : [];
  }
  const before = rows(parseFragment(current));
  const after = rows(parseFragment(suggested));
  return before.some((key, index) => before.indexOf(key) === before.lastIndexOf(key) &&
    after.indexOf(key) === after.lastIndexOf(key) && after.includes(key) && after.indexOf(key) !== index);
}

/** Align equal siblings before comparing gaps, so inserted rows do not shift every cell. */
export function RichTextStructureDiff({ current, suggested, renderReview, reviewFormatting }: { current: string; suggested: string;
  reviewFormatting?: boolean;
  renderReview?: (before: number[] | null, after: number[] | null) => ReactNode;
}) {
  const pathOf = (node: Node | undefined): number[] | null => {
    if (!node) return null;
    const path: number[] = [];
    let current = node;
    while ("parentNode" in current && current.parentNode) {
      path.unshift(current.parentNode.childNodes.indexOf(current as DefaultTreeAdapterMap["childNode"]));
      current = current.parentNode;
    }
    return path;
  };
  const html = (node: Node) => node.nodeName === "#text"
    ? (node as DefaultTreeAdapterMap["textNode"]).value : serializeOuter(node);
  const children = (node: Node) => "childNodes" in node
    ? node.childNodes.filter(child => child.nodeName !== "#text" || html(child).trim()) : [];
  const signature = (node: Node) => comparableAiFieldContent(html(node), reviewFormatting);

  function render(before: Node | undefined, after: Node | undefined, key: string): ReactNode {
    const node = after ?? before;
    if (!node) return null;
    const oldHtml = before ? html(before) : "";
    const newHtml = after ? html(after) : "";
    const equal = before && after && signature(before) === signature(after);
    if ("tagName" in node && containerTags.includes(node.tagName)) {
      const attrs = { key, ...richTextTableAttributes(node) };
      if (node.tagName === "col") return createElement("col", attrs);
      // Keep real table elements around changed content, including added/removed rows.
      const span = (cell: Node | undefined, name: string) => cell && "attrs" in cell
        ? Number(cell.attrs.find(attr => attr.name === name)?.value ?? 1) : 1;
      const spanChanged = before && after && ["colspan", "rowspan"].some(name => span(before, name) !== span(after, name));
      const content = ["td", "th", "li"].includes(node.tagName)
        ? spanChanged ? <div className="flex flex-col gap-2"><div className="text-xs text-muted-foreground"><span>Current</span>: {span(before, "colspan")} columns × {span(before, "rowspan")} rows<br /><span>Suggested</span>: {span(after, "colspan")} columns × {span(after, "rowspan")} rows</div>
          <FieldText value={serialize(node)} /></div>
          : equal ? <FieldText value={serialize(node)} />
          : <AiFieldDiff current={before && "childNodes" in before ? serialize(before) : ""}
            reviewFormatting={reviewFormatting}
            suggested={after && "childNodes" in after ? serialize(after) : ""} />
        : align(before ? children(before) : [], after ? children(after) : [], key);
      const element = createElement(node.tagName, attrs, ["td", "th", "li"].includes(node.tagName)
        ? <>{content}{renderReview?.(pathOf(before), pathOf(after))}</> : content);
      return ["ul", "ol"].includes(node.tagName)
        ? <div key={key}>{element}{renderReview?.(pathOf(before), pathOf(after))}</div> : element;
    }
    if (equal) return <div key={key}><FieldText value={newHtml} />{renderReview?.(pathOf(before), pathOf(after))}</div>;
    if (before && after && "tagName" in before && "tagName" in after &&
      before.tagName === after.tagName && children(node).some(child => child.nodeName === "table")) {
      return <div key={key}>{align(children(before), children(after), key)}</div>;
    }
    return <div key={key}><AiFieldDiff current={oldHtml} suggested={newHtml} reviewFormatting={reviewFormatting} />{renderReview?.(pathOf(before), pathOf(after))}</div>;
  }

  function align(before: Node[], after: Node[], parent: string): ReactNode[] {
    const sameNodeKind = (oldNode: Node, newNode: Node) => oldNode.nodeName === newNode.nodeName;
    const oldKeys = before.map(signature);
    const newKeys = after.map(signature);
    const lengths = Array.from({ length: before.length + 1 }, () => new Uint32Array(after.length + 1));
    for (let i = before.length - 1; i >= 0; i--) {
      for (let j = after.length - 1; j >= 0; j--) {
        lengths[i][j] = oldKeys[i] === newKeys[j] ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
      }
    }
    const output: ReactNode[] = [];
    let i = 0;
    let j = 0;
    function gap(oldEnd: number, newEnd: number) {
      const oldCount = oldEnd - i;
      const newCount = newEnd - j;
      const canPair = oldCount === newCount && before.slice(i, oldEnd).every((node, index) => sameNodeKind(node, after[j + index]));
      if (canPair) {
        while (i < oldEnd && j < newEnd) output.push(render(before[i++], after[j++], `${parent}-${i}-${j}`));
      } else {
        while (i < oldEnd) output.push(render(before[i++], undefined, `${parent}-${i}-${j}`));
        while (j < newEnd) output.push(render(undefined, after[j++], `${parent}-${i}-${j}`));
      }
    }
    while (i < before.length && j < after.length) {
      let oldEnd = i;
      let newEnd = j;
      while (oldEnd < before.length && newEnd < after.length && oldKeys[oldEnd] !== newKeys[newEnd]) {
        const skipOld = lengths[oldEnd + 1][newEnd];
        const skipNew = lengths[oldEnd][newEnd + 1];
        if (sameNodeKind(before[oldEnd], after[newEnd]) && skipOld === skipNew) break;
        if (skipOld > skipNew) oldEnd++;
        else newEnd++;
      }
      gap(oldEnd, newEnd);
      if (i < before.length && j < after.length) {
        output.push(render(before[i], after[j], `${parent}-${i}-${j}-equal`));
        i++;
        j++;
      }
    }
    gap(before.length, after.length);
    return output;
  }

  return <div className="rich-text-content overflow-x-auto [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-border [&_td]:p-2 [&_th]:border [&_th]:border-border [&_th]:p-2">
    {align(children(parseFragment(current)), children(parseFragment(suggested)), "root")}
    {renderReview?.([], [])}
  </div>;
}
