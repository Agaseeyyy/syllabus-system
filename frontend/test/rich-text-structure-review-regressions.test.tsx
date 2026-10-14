import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { RichTextAiDiff } from "@/modules/syllabus/components/editor/rich-text-ai-diff";

afterEach(cleanup);

it("keeps retained rows neutral when one row is removed and another is added", () => {
  const current = '<table><tr><td>Remove me</td><td>Old descriptor</td></tr><tr><td>Retained criterion</td><td>Retained descriptor</td></tr></table>';
  const suggested = '<table><tr><td>Retained criterion</td><td>Retained descriptor</td></tr><tr><td>Added criterion</td><td>Added descriptor</td></tr></table>';
  render(<RichTextAiDiff current={current} suggested={suggested} />);
  expect(screen.getAllByText("Retained criterion")).toHaveLength(1);
  expect(screen.getAllByText("Retained descriptor")).toHaveLength(1);
});

it("shows a structural change when cell spans change but cell text does not", () => {
  const current = '<table><tr><td colspan="2">Same content</td></tr></table>';
  const suggested = '<table><tr><td>Same content</td></tr></table>';
  render(<RichTextAiDiff current={current} suggested={suggested} />);
  expect(document.querySelector("td")?.getAttribute("colspan")).toBeNull();
  expect(screen.queryByText("Current")).not.toBeNull();
  expect(screen.queryByText("Suggested")).not.toBeNull();
});
