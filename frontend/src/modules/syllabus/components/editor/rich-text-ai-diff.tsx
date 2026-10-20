import { createElement, type ReactNode } from "react";
import { parseFragment, serialize, type DefaultTreeAdapterMap } from "parse5";
import { alignRichTextReviewUnits, richTextReviewUnits, richTextReviewShape } from "@syllabus-system/shared";
import { cleanHtmlForDisplay } from "@/shared/utils/rich-text";
import { comparableAiFieldContent } from "@/modules/syllabus/utils/ai-field-content";
import { AiFieldDiff, FieldText } from "./section-ai-diff-parts";
import { hasShiftedRichTextRows, richTextTableAttributes, RichTextStructureDiff } from "./rich-text-structure-diff";

type Node = DefaultTreeAdapterMap["node"];
export function RichTextAiDiff({ current, suggested, disabled, disabledHint, reviewedFields, onReview, authorizedNodeIds, renderReview, reviewFormatting, reviewGenerated, wholeFieldKey }: {
  reviewGenerated?: boolean;
  reviewFormatting?: boolean;
  wholeFieldKey?: string;
  renderReview?: (before: number[] | null, after: number[] | null) => ReactNode;
  current: string; suggested: string; disabled?: boolean; disabledHint?: string;
  reviewedFields?: Record<string, "accept" | "reject">;
  authorizedNodeIds?: string[];
  onReview?: (key: string, nodeIds: string[], decision: "accept" | "reject") => void;
}) {
  const sameShape = richTextReviewShape(current) === richTextReviewShape(suggested) && !hasShiftedRichTextRows(current, suggested);
  if (!reviewGenerated && (renderReview || !sameShape)) return <RichTextStructureDiff current={current} suggested={suggested} renderReview={renderReview} reviewFormatting={reviewFormatting} />;
  const before = sameShape ? richTextReviewUnits(current) : [];
  const after = richTextReviewUnits(suggested);
  const aligned = reviewGenerated ? alignRichTextReviewUnits(current, suggested) : [];
  const hasUnmatchedRemoval = aligned.some(entry => entry.current && !entry.suggested);
  if (reviewGenerated && hasUnmatchedRemoval && wholeFieldKey) {
    const reviewed = reviewedFields?.[JSON.stringify([0, wholeFieldKey])];
    return <div className="flex flex-col gap-2">
      <p className="text-xs text-muted-foreground">
        This suggestion changes the field structure. Review it as one replacement.
      </p>
      <AiFieldDiff current={current} suggested={suggested}
        reviewFormatting={reviewFormatting}
        disabled={disabled} disabledHint={disabledHint} reviewed={reviewed}
        onAccept={onReview ? () => onReview(wholeFieldKey, [], "accept") : undefined}
        onReject={onReview ? () => onReview(wholeFieldKey, [], "reject") : undefined} />
    </div>;
  }
  if (!reviewGenerated && (!before.length || !after.length || JSON.stringify(before.map(unit => unit.key)) !== JSON.stringify(after.map(unit => unit.key)))) {
    return <RichTextStructureDiff current={current} suggested={suggested} renderReview={renderReview} reviewFormatting={reviewFormatting} />;
  }
  const root = parseFragment(suggested);
  function render(node: Node, path: number[]): ReactNode {
    const key = JSON.stringify(path);
    if (node.nodeName === "#text") return (node as DefaultTreeAdapterMap["textNode"]).value;
    if (!("tagName" in node)) return null;
    const attrs = { key, ...richTextTableAttributes(node) };
    if (node.tagName === "col") return createElement("col", attrs);
    if (["colgroup", "caption"].includes(node.tagName)) return createElement(node.tagName, attrs,
      node.childNodes.map((child, index) => render(child, [...path, index])));
    const oldUnit = reviewGenerated ? aligned.find(entry => entry.suggested?.key === key)?.current : before.find(unit => unit.key === key);
    const newUnit = after.find(unit => unit.key === key);
    const nodeIds = reviewGenerated ? newUnit?.nodeIds ?? [] : oldUnit?.nodeIds.filter(id => authorizedNodeIds?.includes(id)) ?? [];
    const reviewed = reviewedFields?.[JSON.stringify([0, key])];
    const changed = newUnit && comparableAiFieldContent(oldUnit?.html ?? "", reviewFormatting) !== comparableAiFieldContent(newUnit.html, reviewFormatting);
    const content = changed && !reviewed ? <AiFieldDiff current={oldUnit?.html ?? ""} suggested={newUnit.html}
      reviewFormatting={reviewFormatting}
      disabled={disabled} disabledHint={disabledHint}
      onAccept={onReview && (reviewGenerated || nodeIds.length) ? () => onReview(key, nodeIds, "accept") : undefined}
      onReject={onReview && (reviewGenerated || nodeIds.length) ? () => onReview(key, nodeIds, "reject") : undefined} /> : null;
    if ((oldUnit && newUnit && !changed) || reviewed) {
      const inner = <><FieldText value={reviewed === "reject" ? oldUnit?.html ?? "" : newUnit?.html ?? ""} />
        {reviewGenerated && reviewed ? <p className="text-xs text-muted-foreground">{reviewed === "accept" ? "Selected" : "Rejected"} · apply section to save</p> : null}</>;
      if (!["td", "th"].includes(node.tagName)) return <div key={key}>{inner}</div>;
      return createElement(node.tagName, attrs, inner);
    }
    if (content) {
      const inner = content;
      return ["td", "th"].includes(node.tagName) ? createElement(node.tagName, attrs, inner) : <div key={key}>{inner}</div>;
    }
    if (!["table", "thead", "tbody", "tfoot", "tr", "td", "th", "div"].includes(node.tagName)) {
      return <div key={key}><FieldText value={cleanHtmlForDisplay(serialize({ nodeName: "#document-fragment", childNodes: [node] } as DefaultTreeAdapterMap["documentFragment"]))} /></div>;
    }
    return createElement(node.tagName, attrs, node.childNodes.map((child, index) => render(child, [...path, index])));
  }
  return <div className="rich-text-content overflow-x-auto [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-border [&_td]:p-2 [&_th]:border [&_th]:border-border [&_th]:p-2">
    {aligned.filter(entry => entry.current && !entry.suggested).map(entry => <div key={`removed-${entry.current!.key}`} className="mb-2">
      <AiFieldDiff current={entry.current!.html} suggested="" reviewFormatting={reviewFormatting} />
    </div>)}
    {root.childNodes.map((node, index) => render(node, [index]))}
  </div>;
}
