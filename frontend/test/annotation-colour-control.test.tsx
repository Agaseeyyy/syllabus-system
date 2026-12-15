import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AnnotationDimensionsEditor } from "@/modules/settings/components/annotation-dimensions-editor";
import { saveAnnotationSettings } from "@/modules/settings/actions/annotation-settings.action";
import { RichTextAnnotationControls } from "@/shared/components/forms/rich-text-annotation-controls";
import { AnnotationDimensionsProvider } from "@/shared/components/forms/annotation-dimensions-context";
import { defaultAnnotationDimensions } from "@syllabus-system/shared";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

vi.mock("@/modules/settings/actions/annotation-settings.action", () => ({
  saveAnnotationSettings: vi.fn(async (_programId: string, dimensions: unknown) => ({
    ok: true as const,
    data: { revision: 2, dimensions },
  })),
}));

afterEach(cleanup);

const withCustom = () => [
  ...defaultAnnotationDimensions(),
  {
    key: "dei",
    label: "DEI",
    name: "Diversity, Equity and Inclusion",
    color: "magenta" as const,
    guidance: "",
    auto: true,
    enabled: true,
    builtin: false,
  },
];

function renderEditor() {
  return render(
    <AnnotationDimensionsEditor
      programId="prog_1"
      programName="BSIT"
      initialDimensions={withCustom()}
    />,
  );
}

/** The dimension-list row button (its text content starts with the key). */
function selectDimensionRow(key: string) {
  const list = screen.getByRole("list", { name: "Highlight dimensions" });
  const row = [...list.querySelectorAll("button")].find(button =>
    button.textContent.trim().toLowerCase().startsWith(key),
  );
  if (!row) throw new Error(`no dimension row for ${key}`);
  fireEvent.click(row);
}

describe("AnnotationDimensionsEditor colour control", () => {
  it("shows the palette, marks the current colour, and disables colours other dimensions use", () => {
    renderEditor();
    // Default selection is the first dimension (SDG, cyan).
    fireEvent.click(screen.getByRole("button", { name: /^Cyan highlight colour$/ }));
    // The click above only proves the button exists; select the custom row.
    selectDimensionRow("dei");

    const magenta = screen.getByRole("button", { name: /^Magenta highlight colour$/ });
    expect(magenta.getAttribute("aria-pressed")).toBe("true");
    expect((magenta as HTMLButtonElement).disabled).toBe(false);

    const cyan = screen.getByRole("button", { name: /Cyan: used by SDG/ });
    expect((cyan as HTMLButtonElement).disabled).toBe(true);
    expect(cyan.getAttribute("title")).toContain("Used by SDG");
    expect(screen.getByText(/Magenta selected/)).toBeTruthy();
  });

  it("saves the picked colour with the rest of the form and keeps it selected", async () => {
    renderEditor();
    selectDimensionRow("dei");
    fireEvent.click(screen.getByRole("button", { name: /^Blue highlight colour$/ }));

    fireEvent.click(screen.getByRole("button", { name: /Save highlights/ }));

    await waitFor(() => expect(saveAnnotationSettings).toHaveBeenCalled());
    const savedDimensions = vi.mocked(saveAnnotationSettings).mock.calls.at(-1)?.[1] ?? [];
    expect(savedDimensions.find(dimension => dimension.key === "dei")?.color).toBe("blue");

    const blue = await screen.findByRole("button", { name: /^Blue highlight colour$/ });
    expect(blue.getAttribute("aria-pressed")).toBe("true");
  });

  it("a new dimension starts on the first unused palette colour", () => {
    renderEditor();
    fireEvent.click(screen.getByRole("button", { name: /Add dimension/ }));
    // The new row becomes the selection; magenta is taken by DEI, so the new
    // custom dimension holds blue, the next unused palette colour.
    const blue = screen.getByRole("button", { name: /^Blue highlight colour$/ });
    expect(blue.getAttribute("aria-pressed")).toBe("true");
    // Typing the label regenerates the unsaved key; the detail pane must stay
    // on the new dimension, not fall back to the first one.
    fireEvent.change(screen.getByLabelText("Label"), { target: { value: "Access" } });
    expect(screen.getByRole("button", { name: /^Blue highlight colour$/ }).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("RichTextAnnotationControls ribbon dimensions", () => {
  const custom = (overrides: object) => ({
    key: "dei",
    label: "DEI",
    name: "Diversity, Equity and Inclusion",
    color: "magenta" as const,
    guidance: "",
    auto: true,
    enabled: true,
    builtin: false,
    ...overrides,
  });

  it("renders one control per configured enabled auto dimension, custom included", () => {
    render(
      <AnnotationDimensionsProvider
        dimensions={[
          ...withCustom(),
          custom({ key: "offdim", label: "Off", name: "Disabled dimension", enabled: false }),
          custom({ key: "manualdim", label: "Manual", name: "Manual-only dimension", auto: false }),
        ]}
      >
        <RichTextAnnotationControls />
      </AnnotationDimensionsProvider>,
    );

    const dei = screen.getByRole("button", { name: /DEI highlight: Diversity, Equity and Inclusion/ });
    expect(dei.textContent).toContain("DEI");
    expect(dei.querySelector("span")?.className).toContain("annotation-swatch-magenta");
    expect(dei.getAttribute("aria-keyshortcuts")).toBeNull();
    expect(dei.getAttribute("title")).toBe("Diversity, Equity and Inclusion highlight");
    expect(screen.queryByRole("button", { name: /Off highlight/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Manual highlight/ })).toBeNull();
    // Built-ins keep their shortcuts.
    expect(screen.getByRole("button", { name: /SDG highlight/ }).getAttribute("aria-keyshortcuts")).toBe("Alt+Shift+1");
    expect(screen.getByRole("button", { name: /GAD highlight/ }).getAttribute("title")).toContain("(Alt+Shift+2)");
  });

  it("falls back to the three built-ins when no dimensions are configured", () => {
    render(<RichTextAnnotationControls />);
    const buttons = screen.getAllByRole("button", { name: /highlight:/ });
    expect(buttons).toHaveLength(3);
    expect(screen.getByRole("button", { name: /AI highlight/ }).getAttribute("aria-keyshortcuts")).toBe("Alt+Shift+3");
  });
});
