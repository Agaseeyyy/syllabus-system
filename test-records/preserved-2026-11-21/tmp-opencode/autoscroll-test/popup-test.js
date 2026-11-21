const assert = require("assert");
const { chromium } = require("/home/agaseeyyy/.config/nvm/versions/node/v22.23.1/lib/node_modules/@playwright/mcp/node_modules/playwright-core");

(async () => {
  const browser = await chromium.launch({
    executablePath:
      "/home/agaseeyyy/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    const page = await browser.newPage({ viewport: { width: 400, height: 900 } });

    await page.addInitScript(() => {
      window.__sent = [];
      window.__runtimeListeners = [];
      window.__storageListeners = [];
      window.__tabUrl = "https://www.netacad.com/course/lesson/1";
      window.__session = {
        active: true,
        paused: false,
        tabId: 7,
        pageCount: 2,
        speed: 40,
        reason: "",
        detail: "",
      };

      window.chrome = {
        runtime: {
          lastError: undefined,
          sendMessage(message, callback) {
            window.__sent.push(message);
            let response = { ok: true };
            if (message.action === "autoScrollGetSession") {
              response = {
                ok: true,
                enabled: true,
                speed: 40,
                session: window.__session,
              };
            }
            if (typeof callback === "function") callback(response);
          },
          onMessage: {
            addListener(listener) {
              window.__runtimeListeners.push(listener);
            },
          },
        },
        storage: {
          sync: {
            get(keys, callback) {
              callback({
                geminiApiKey: "test-key",
                geminiModel: "gemini-3.1-flash-lite",
                showAnswers: true,
                processOnSwitch: true,
                autoScrollEnabled: true,
                autoScrollSpeed: 40,
              });
            },
            set(values, callback) {
              if (typeof callback === "function") callback();
            },
          },
          onChanged: {
            addListener(listener) {
              window.__storageListeners.push(listener);
            },
          },
        },
        tabs: {
          query(query, callback) {
            callback([{ id: 7, url: window.__tabUrl }]);
          },
          sendMessage(tabId, message, callback) {
            if (typeof callback === "function") callback({ success: true, result: true });
          },
        },
      };
    });

    await page.goto(
      "file:///home/agaseeyyy/Downloads/netacad-autoanswer-main/popup.html",
    );
    await page.waitForFunction(
      () => document.getElementById("autoScrollStatus").textContent.includes("Scrolling"),
    );

    let state = await page.evaluate(() => ({
      toggle: document.getElementById("autoScrollToggle").checked,
      speed: document.getElementById("autoScrollSpeed").value,
      status: document.getElementById("autoScrollStatus").textContent,
    }));
    assert.strictEqual(state.toggle, true);
    assert.strictEqual(state.speed, "40");
    assert.ok(state.status.includes("page 2"));
    assert.ok(state.status.includes("40 px/s"));

    // Toggle off.
    await page.evaluate(() => {
      const toggle = document.getElementById("autoScrollToggle");
      toggle.checked = false;
      toggle.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.waitForFunction(() =>
      window.__sent.some(
        (message) => message.action === "autoScrollStop" && message.tabId === 7,
      ),
    );

    // Change speed.
    await page.evaluate(() => {
      const select = document.getElementById("autoScrollSpeed");
      select.value = "60";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.waitForFunction(() =>
      window.__sent.some(
        (message) => message.action === "autoScrollSetSpeed" && message.speed === 60,
      ),
    );

    // Simulate a paused status message.
    await page.evaluate(() => {
      for (const listener of window.__runtimeListeners) {
        listener(
          {
            action: "autoScrollStatus",
            status: {
              running: true,
              paused: true,
              reason: "Sidebar items are still unchecked.",
              detail: "Unchecked: 1.3 Current Lesson",
              pageCount: 2,
              speed: 60,
            },
          },
          { tab: { id: 7 } },
        );
      }
    });
    state = await page.evaluate(() => ({
      status: document.getElementById("autoScrollStatus").textContent,
      tone: document.getElementById("autoScrollStatus").dataset.tone,
    }));
    assert.ok(state.status.includes("Paused"));
    assert.ok(state.status.includes("Sidebar items are still unchecked"));
    assert.strictEqual(state.tone, "paused");

    // Storage change should re-check the toggle.
    await page.evaluate(() => {
      for (const listener of window.__storageListeners) {
        listener(
          {
            autoScrollEnabled: { newValue: true },
            autoScrollSpeed: { newValue: 100 },
          },
          "sync",
        );
      }
    });
    state = await page.evaluate(() => ({
      toggle: document.getElementById("autoScrollToggle").checked,
      speed: document.getElementById("autoScrollSpeed").value,
    }));
    assert.strictEqual(state.toggle, true);
    assert.strictEqual(state.speed, "100");

    // Non-NetAcad pages should be rejected.
    await page.evaluate(() => {
      window.__tabUrl = "https://example.com/";
      const toggle = document.getElementById("autoScrollToggle");
      toggle.checked = true;
      toggle.dispatchEvent(new Event("change", { bubbles: true }));
    });
    state = await page.evaluate(() => ({
      status: document.getElementById("autoScrollStatus").textContent,
      checked: document.getElementById("autoScrollToggle").checked,
    }));
    assert.ok(state.status.includes("NetAcad"));
    assert.strictEqual(state.checked, false);

    console.log("Popup auto-scroll tests passed.");
    console.log(JSON.stringify(state));
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
