import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useSdgRecommendations, type SdgSuggestionResult } from "@/modules/syllabus/hooks/use-sdg-recommendations";
import { SdgRecommendations } from "@/modules/syllabus/components/sdg-recommendations";
import { StandardChoiceFields } from "@/modules/syllabus/components/create-syllabus/standard-choice-fields";

afterEach(cleanup);
const suggestions = [{ id: "SDG9", reason: "Builds resilient web infrastructure." }];
const options = [{ id: "SDG9", label: "SDG 9: Industry, Innovation and Infrastructure" }];

it("automatically recommends once in Strict Mode and requires explicit faculty acceptance", async () => {
  const request = vi.fn().mockResolvedValue({ ok: true, suggestions });
  const onSelect = vi.fn();
  render(<StrictMode><SdgRecommendations options={options} selectedIds={[]} evidenceKey="web systems" hasEvidence disabled={false} request={request} onSelect={onSelect} /></StrictMode>);
  await screen.findByText(suggestions[0].reason);
  expect(request).toHaveBeenCalledOnce();
  expect(onSelect).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Add this SDG" }));
  expect(onSelect).toHaveBeenCalledWith(["SDG9"]);
});

it("skips automatic requests for courses with SDGs or without meaningful evidence", () => {
  const request = vi.fn();
  const { rerender } = renderHook(({ selectedCount, hasEvidence }) => useSdgRecommendations({ selectedCount, hasEvidence, evidenceKey: "one", disabled: false, request }), { initialProps: { selectedCount: 1, hasEvidence: true } });
  rerender({ selectedCount: 0, hasEvidence: false });
  expect(request).not.toHaveBeenCalled();
});

it("discards late responses after content changes and explicitly regenerates using current evidence", async () => {
  let finish!: (value: SdgSuggestionResult) => void;
  const request = vi.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValue({ ok: true, suggestions });
  const { result, rerender } = renderHook(({ evidenceKey }) => useSdgRecommendations({ evidenceKey, selectedCount: 0, hasEvidence: true, disabled: false, request }), { initialProps: { evidenceKey: "old" } });
  await waitFor(() => expect(request).toHaveBeenCalledOnce());
  rerender({ evidenceKey: "new" });
  await act(async () => { finish({ ok: true, suggestions: [{ id: "SDG4", reason: "Stale result" }] }); });
  expect(result.current.suggestions).toEqual([]);
  await act(async () => { await result.current.suggest(); });
  expect(result.current.suggestions).toEqual(suggestions);
  expect(request).toHaveBeenCalledTimes(2);
  rerender({ evidenceKey: "changed again" });
  expect(result.current.outdated).toBe(true);
  expect(result.current.suggestions).toEqual([]);
});

it("supports retries and empty results without selecting anything", async () => {
  const request = vi.fn().mockResolvedValueOnce({ ok: false, error: "Provider timed out." }).mockResolvedValue({ ok: true, suggestions: [] });
  const onSelect = vi.fn();
  render(<SdgRecommendations options={options} selectedIds={[]} evidenceKey="web" hasEvidence disabled={false} request={request} onSelect={onSelect} />);
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Suggest course SDGs" }));
  await screen.findByText(/SAM found no supported suggestions/);
  expect(onSelect).not.toHaveBeenCalled();
});

it("shows required SDGs with an explicit selected count and manual selection", () => {
  const onChange = vi.fn();
  render(<StandardChoiceFields catalogs={[{ key: "sdg", label: "SDGs", selectionMode: "multiple", options, fieldNames: ["_courseSdgs"], requiredFields: ["_courseSdgs"] }]} selections={{}} onChange={onChange} />);
  expect(screen.getByText("Course SDGs (required)")).toBeTruthy();
  expect(screen.getByText(/0 selected. Select at least one/)).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox"));
  expect(onChange).toHaveBeenCalledWith("_courseSdgs", ["SDG9"]);
});
