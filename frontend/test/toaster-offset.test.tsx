import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ToasterProps } from "sonner";

const captured: { props?: ToasterProps } = {};

vi.mock("sonner", () => ({
  Toaster: (props: ToasterProps) => {
    captured.props = props;
    return null;
  },
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: "light" }),
}));

import { Toaster } from "@/shared/components/ui/sonner";

afterEach(() => {
  cleanup();
  captured.props = undefined;
});

describe("app Toaster", () => {
  it("offsets toasts below the header so they never cover header triggers", () => {
    render(<Toaster position="top-right" />);
    // A 64px offset keeps an open toast clear of the ~56px app header,
    // including the workspace Download button at top-right.
    expect(captured.props?.offset).toBe("64px");
  });

  it("still respects a caller-provided offset override", () => {
    render(<Toaster position="top-right" offset={8} />);
    expect(captured.props?.offset).toBe(8);
  });
});
