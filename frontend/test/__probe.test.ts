// @vitest-environment node
// WHY: documents/enforces the sandbox constraint the manual jsdom global exists to
// solve — a jsdom Vitest worker cannot boot inside the runner's hardcoded 60s start
// window here, so hook/DOM tests run under node and install jsdom via ./jsdom-env.
// This guards that the shim provides the globals those tests depend on.
import "./jsdom-env";

import { describe, expect, it } from "vitest";

describe("jsdom-env shim", () => {
  it("provides the DOM globals hook tests rely on", () => {
    expect(typeof window).toBe("object");
    expect(typeof document).toBe("object");
    expect(typeof Element).toBe("function");
    expect((globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT).toBe(true);
  });
});
