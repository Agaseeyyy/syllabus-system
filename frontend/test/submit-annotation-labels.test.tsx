// @vitest-environment node
// Runs under the node environment with a manual jsdom global (see jsdom-env.ts),
// same as use-auto-save-coordination.test.tsx.
import "./jsdom-env";

import { act, renderHook } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  submit: vi.fn(),
  update: vi.fn(),
  warning: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("@/modules/syllabus/actions/submit-syllabus.action", () => ({
  submitSyllabus: (...a: unknown[]) => mocks.submit(...a),
}));
vi.mock("@/modules/syllabus/actions/update-syllabus.action", () => ({
  updateSyllabus: (...a: unknown[]) => mocks.update(...a),
}));
vi.mock("sonner", () => ({
  toast: {
    warning: (...a: unknown[]) => mocks.warning(...a),
    success: (...a: unknown[]) => mocks.success(...a),
    error: (...a: unknown[]) => mocks.error(...a),
  },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

import { useSubmitSyllabus } from "@/modules/syllabus/hooks/use-submit-syllabus";
import { AnnotationDimensionsProvider } from "@/shared/components/forms/annotation-dimensions-context";
import type { AnnotationDimensionConfig } from "@syllabus-system/shared";
import type { SyllabusContents, SyllabusDraftFormValues } from "@/modules/syllabus/types/syllabus";

const identity = (contents: SyllabusContents) => contents;

const DIMENSIONS: AnnotationDimensionConfig[] = [
  { key: "sdg", label: "SDG", name: "Sustainable Development Goal", color: "cyan", guidance: "", auto: true, enabled: true, builtin: true },
  { key: "gad", label: "GAD", name: "Gender and Development", color: "yellow", guidance: "", auto: true, enabled: true, builtin: true },
  { key: "ai", label: "AI", name: "Artificial Intelligence", color: "green", guidance: "", auto: true, enabled: true, builtin: true },
  { key: "dei", label: "DEI", name: "Diversity, Equity and Inclusion", color: "magenta", guidance: "", auto: true, enabled: true, builtin: false },
];

function setup(dimensions?: AnnotationDimensionConfig[]) {
  const { result } = renderHook(
    () => {
      const form = useForm<SyllabusDraftFormValues>({
        defaultValues: { contents: { notes: "clean" } as unknown as SyllabusContents },
      });
      return useSubmitSyllabus(form, "syllabus_1", identity);
    },
    {
      wrapper: ({ children }) => (
        <AnnotationDimensionsProvider dimensions={dimensions}>{children}</AnnotationDimensionsProvider>
      ),
    },
  );
  return result;
}

describe("useSubmitSyllabus annotation warning", () => {
  it("names a custom dimension by its configured label and points at the Highlights buttons", async () => {
    mocks.submit.mockResolvedValue({
      ok: true,
      annotationCoverage: { keys: [], unmarked: ["dei"], counts: {}, hasContent: true },
    });
    const result = setup(DIMENSIONS);

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(mocks.warning).toHaveBeenCalledTimes(1);
    const [title, options] = mocks.warning.mock.calls[0] as [string, { description: string }];
    expect(title).toBe("Syllabus submitted without annotation highlights");
    expect(options.description).toContain("Unmarked dimensions: DEI.");
    // The ribbon group is called Highlights; the old "SDG, GAD, and AI buttons" copy is stale.
    expect(options.description).toContain("Use the Highlights buttons in the editor toolbar");
    expect(options.description).not.toContain("SDG, GAD, and AI buttons");
  });

  it("falls back to the built-in label for a built-in key and to the raw key otherwise", async () => {
    mocks.submit.mockResolvedValue({
      ok: true,
      annotationCoverage: { keys: [], unmarked: ["sdg", "unknown_key"], counts: {}, hasContent: true },
    });
    const result = setup(DIMENSIONS);

    await act(async () => {
      await result.current.handleSubmit();
    });

    const [, options] = mocks.warning.mock.calls[0] as [string, { description: string }];
    expect(options.description).toContain("Unmarked dimensions: SDG, unknown_key.");
  });
});
