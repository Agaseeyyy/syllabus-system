const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { chromium } = require("/home/agaseeyyy/.config/nvm/versions/node/v22.23.1/lib/node_modules/@playwright/mcp/node_modules/playwright-core");

const projectDir = "/home/agaseeyyy/Downloads/netacad-autoanswer-main";
const autoscrollSource = fs.readFileSync(path.join(projectDir, "autoscroll.js"), "utf8");
const chromeStub = fs.readFileSync("/tmp/opencode/autoscroll-test/chrome-stub.js", "utf8");

const html = `<!doctype html>
<html><head><style>
  body { margin: 0; font-family: Arial, sans-serif; }
  app-root { display: block; }
</style></head><body>
  <app-root id="appRoot"></app-root>
  <script>
    const appRoot = document.getElementById("appRoot");
    const appShadow = appRoot.attachShadow({ mode: "open" });
    appShadow.innerHTML = \`
      <style>
        .layout { display: flex; gap: 20px; padding: 16px; }
        page-view { display: block; width: 660px; height: 580px; overflow-y: auto; border: 1px solid #ccc; }
        .course-outline { width: 300px; height: 580px; overflow: auto; border: 1px solid #ccc; padding: 10px; box-sizing: border-box; }
        .tabs { display: flex; gap: 8px; border-bottom: 1px solid #ddd; padding-bottom: 8px; margin-bottom: 8px; }
        .tab { padding: 6px 8px; border: 0; background: #eee; cursor: pointer; }
        .tab.active { background: #dbeafe; font-weight: 700; }
        .outline-list { list-style: none; margin: 0; padding: 0; }
        .outline-list li { padding: 6px 4px; border-left: 3px solid transparent; }
        .outline-list li.active { border-left-color: #2e7d32; background: #e8f5e9; }
        .outline-list a { color: #222; text-decoration: none; display: flex; gap: 8px; align-items: center; }
        .icon { display: inline-block; width: 14px; height: 14px; border-radius: 50%; background: #2e7d32; flex: 0 0 auto; }
        .icon.empty { background: transparent; border: 1px solid #9e9e9e; }
        mat-icon { display: inline-block; width: 14px; height: 14px; line-height: 14px; font-size: 14px; color: #2e7d32; flex: 0 0 auto; }
        mat-icon.empty { color: #9e9e9e; }
        .status-icon { width: 14px; height: 14px; flex: 0 0 auto; }
        .ratio { color: #666; font-size: 12px; margin-left: auto; }
      </style>
      <div class="layout">
        <page-view id="pageView"></page-view>
        <aside class="course-outline">
          <div class="tabs" role="tablist">
            <button class="tab active" role="tab" aria-selected="true">Course Outline</button>
            <button class="tab" role="tab" aria-selected="false">Resources</button>
          </div>
          <ul class="outline-list">
            <li><a href="#"><span class="icon" shape="check-circle"></span>1.1 Introduction <span class="ratio">1/1</span></a></li>
            <li><a href="#"><mat-icon svgIcon="check-circle"></mat-icon>1.2 Basics <span class="ratio">1/1</span></a></li>
            <li class="active"><a href="#" class="current"><svg class="status-icon" viewBox="0 0 24 24" style="fill:#2e7d32"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>4.1.3 The &lt;style&gt; Element and the Internal Stylesheet</a></li>
            <li><a href="#"><mat-icon class="empty">radio_button_unchecked</mat-icon>4.2. HTML Styling and Layout – Part 2 <span class="ratio">0/3</span></a></li>
          </ul>
        </aside>
      </div>
    \`;

    const pageView = appShadow.getElementById("pageView");
    const pvShadow = pageView.attachShadow({ mode: "open" });
    pvShadow.innerHTML = \`
      <style>
        .content { padding: 24px; }
        .tall { height: 1500px; background: linear-gradient(#fff, #eef); }
      </style>
      <div class="content">
        <h2>4.1.3 The style Element and the Internal Stylesheet</h2>
        <p>Lesson body text for the NetAcad screenshot scenario.</p>
        <div class="tall"></div>
        <button id="next" type="button">Next</button>
      </div>
    \`;

    let clicks = 0;
    pvShadow.getElementById("next").addEventListener("click", () => {
      clicks += 1;
      window.__nextClicks = clicks;
      pvShadow.querySelector("h2").textContent = "4.1.4 Next Lesson";
      pvShadow.querySelector("p").textContent = "Next page content.";
      pageView.scrollTop = 0;
    });
    window.__nextClicks = 0;
  </script>
  <script>${chromeStub}</script>
</body></html>`;

(async () => {
  const htmlPath = path.join(__dirname, "mock-screenshot.html");
  fs.writeFileSync(htmlPath, html);

  const browser = await chromium.launch({
    executablePath:
      "/home/agaseeyyy/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(`file://${htmlPath}`);
    await page.addScriptTag({ content: autoscrollSource });
    await page.waitForFunction(() => Boolean(window.netacadAutoScroll));

    const scan = await page.evaluate(() => {
      const sidebar = window.netacadAutoScroll.scanSidebar();
      return {
        items: sidebar
          ? sidebar.items.map((item) => ({
              label: item.label,
              status: item.status,
              active: item.active,
            }))
          : null,
        actionable: window.netacadAutoScroll
          .getActionableUnchecked()
          .map((item) => item.label),
        nextText: window.netacadAutoScroll.findNextButton()?.textContent?.trim() || null,
      };
    });

    assert.ok(scan.items, "sidebar should be detected");
    assert.ok(
      !scan.items.some((item) => /^course outline$/i.test(item.label)),
      "Course Outline tab must not be treated as a lesson item",
    );
    const current = scan.items.find((item) => item.active);
    assert.ok(current, "current lesson should be marked active");
    assert.strictEqual(
      current.status,
      "checked",
      "current lesson with a green check icon must be detected as checked",
    );
    const materialIconItem = scan.items.find((item) => item.label.startsWith("1.2"));
    assert.strictEqual(
      materialIconItem?.status,
      "checked",
      "mat-icon/svgIcon completion markers must be detected",
    );
    assert.deepStrictEqual(scan.actionable, [], "no unchecked sidebar items should be reported");
    assert.strictEqual(scan.nextText, "Next");

    await page.evaluate(() => window.netacadAutoScroll.start({ speed: 200, pageCount: 1 }));
    const outcome = await page
      .waitForFunction(
        () => {
          const state = window.netacadAutoScroll.getState();
          return state.paused || (state.pageCount >= 2 && !state.busy);
        },
        { timeout: 40000 },
      )
      .then(() => page.evaluate(() => window.netacadAutoScroll.getState()))
      .catch(async () => {
        const state = await page.evaluate(() => window.netacadAutoScroll.getState());
        return { ...state, timeout: true };
      });

    assert.strictEqual(outcome.paused, false, "auto-scroll should not pause on a completed item");
    assert.strictEqual(outcome.pageCount, 2, "auto-scroll should advance to page 2");

    console.log("Screenshot scenario test passed.");
    console.log(JSON.stringify({ scan, outcome: { paused: outcome.paused, pageCount: outcome.pageCount } }, null, 2));
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
