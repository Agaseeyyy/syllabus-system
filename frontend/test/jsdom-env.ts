// Sandbox workaround, not app code: jsdom instantiation here takes ~100s+, which
// blows Vitest's hardcoded 60s worker-start timeout whenever the config asks for
// `environment: "jsdom"`. Node-environment workers boot in seconds, so hook tests
// opt into `// @vitest-environment node` and install a jsdom global themselves.
// The cost lands in the test phase (governed by testTimeout) instead of boot.
import { JSDOM } from "jsdom";

const dom = new JSDOM(
  "<!doctype html><html><body><div id='root'></div></body></html>",
  { url: "http://localhost/", pretendToBeVisual: true },
);

const { window } = dom;

// window.* values that React / @testing-library read off the global object.
// Typed as string[] because the DOM lib's `keyof Window` does not cover every
// constructor/prop we mirror (e.g. Node, Text, requestIdleCallback).
const winGlobals: string[] = [
  "window",
  "document",
  "navigator",
  "location",
  "history",
  "HTMLElement",
  "HTMLInputElement",
  "HTMLTextAreaElement",
  "HTMLDivElement",
  "HTMLButtonElement",
  "HTMLFormElement",
  "Element",
  "Node",
  "Event",
  "CustomEvent",
  "MouseEvent",
  "KeyboardEvent",
  "FocusEvent",
  "InputEvent",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "MutationObserver",
  "ResizeObserver",
  "DOMParser",
  "XMLSerializer",
  "NodeFilter",
  "Text",
  "DocumentFragment",
  "requestIdleCallback",
  "cancelIdleCallback",
];

for (const key of winGlobals) {
  const value = (window as unknown as Record<string, unknown>)[key];
  if (value === undefined) continue;
  try {
    Object.defineProperty(globalThis, key, {
      value,
      writable: true,
      configurable: true,
    });
  } catch {
    // Some getters (e.g. navigator on Node 22) resist redefinition; skip.
  }
}

// React 19 requires an act() environment flag when driven by
// @testing-library/react; the jsdom vitest preset sets it, our node shim must.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { self?: unknown }).self = globalThis.self ?? window;

export {};
