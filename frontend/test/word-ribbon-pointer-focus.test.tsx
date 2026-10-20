import { createPortal } from "react-dom";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { WordRibbonToolbar } from "@/shared/components/forms/word-ribbon-toolbar";

afterEach(cleanup);

it("allows mouse focus in portaled controls without releasing editor focus for ribbon controls", () => {
  render(<WordRibbonToolbar rightSlot={createPortal(<input aria-label="Dialog position" />, document.body)}>
    <button type="button">Ribbon control</button>
  </WordRibbonToolbar>);

  expect(fireEvent.mouseDown(screen.getByRole("textbox", { name: "Dialog position" }))).toBe(true);
  expect(fireEvent.mouseDown(screen.getByRole("button", { name: "Ribbon control" }))).toBe(false);
});
