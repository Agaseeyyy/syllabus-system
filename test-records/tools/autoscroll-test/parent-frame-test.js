const assert = require("assert");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { chromium } = require("/home/agaseeyyy/.config/nvm/versions/node/v22.23.1/lib/node_modules/@playwright/mcp/node_modules/playwright-core");

const projectDir = "/home/agaseeyyy/Downloads/netacad-autoanswer-main";
const chromeStub = fs.readFileSync("/tmp/opencode/autoscroll-test/chrome-stub.js", "utf8");

const parentHtml = `<!doctype html><html><head><style>
  body { margin: 0; font-family: Arial, sans-serif; }
  .layout { display: flex; gap: 20px; padding: 20px; }
  iframe { width: 700px; height: 600px; border: 1px solid #ccc; }
  .course-sidebar { width: 240px; height: 600px; overflow: auto; border: 1px solid #ccc; padding: 10px; box-sizing: border-box; }
  .course-sidebar ul { list-style: none; margin: 0; padding: 0; }
  .course-sidebar li { padding: 8px; border-bottom: 1px solid #eee; }
  .course-sidebar a { color: #222; text-decoration: none; }
  #topNext { position: fixed; right: 30px; bottom: 30px; padding: 10px 18px; }
</style></head><body>
  <div class="layout">
    <iframe src="/child.html"></iframe>
    <nav class="course-sidebar">
      <ul>
        <li class="completed"><a href="#">1.1 Introduction</a></li>
        <li class="completed"><a href="#">1.2 Basics</a></li>
        <li id="currentItem" class="active completed"><a href="#">1.3 Current Lesson</a></li>
        <li><a href="#">1.4 Next Lesson</a></li>
      </ul>
    </nav>
  </div>
  <button id="topNext" type="button">Next</button>
</body></html>`;

const childHtml = `<!doctype html><html><head><style>
  body { margin: 0; }
  app-root { display: block; }
</style></head><body>
  <app-root id="appRoot"></app-root>
  <script>
    const appRoot = document.getElementById("appRoot");
    const appShadow = appRoot.attachShadow({ mode: "open" });
    appShadow.innerHTML = \`
      <style>
        page-view { display: block; width: 680px; height: 580px; overflow-y: auto; }
        .content { padding: 24px; }
        .tall { height: 1500px; background: linear-gradient(#fff, #eef); }
      </style>
      <page-view id="pageView"></page-view>
    \`;
    const pageView = appShadow.getElementById("pageView");
    const pvShadow = pageView.attachShadow({ mode: "open" });
    pvShadow.innerHTML = \`
      <div class="content">
        <h2>Lesson 1</h2>
        <p>Lesson body text for the mock iframe lesson.</p>
        <div class="tall"></div>
      </div>
    \`;
  </script>
  <script>${chromeStub}</script>
  <script src="/autoscroll.js"></script>
</body></html>`;

const server = http.createServer((req, res) => {
  const url = req.url.split("?")[0];
  if (url === "/" || url === "/parent.html") {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(parentHtml);
    return;
  }
  if (url === "/child.html") {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(childHtml);
    return;
  }
  if (url === "/autoscroll.js") {
    res.writeHead(200, { "Content-Type": "application/javascript" });
    res.end(fs.readFileSync(path.join(projectDir, "autoscroll.js")));
    return;
  }
  res.writeHead(404);
  res.end("not found");
});

(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;

  const browser = await chromium.launch({
    executablePath:
      "/home/agaseeyyy/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(`http://127.0.0.1:${port}/parent.html`);
    await page.waitForFunction(() => {
      const frame = document.querySelector("iframe");
      return frame && frame.contentWindow && frame.contentWindow.netacadAutoScroll;
    });

    const child = page.frames().find((frame) => frame.url().endsWith("/child.html"));
    assert.ok(child, "child frame not found");

    const result = await child.evaluate(() => {
      const sidebar = window.netacadAutoScroll.scanSidebar();
      const next = window.netacadAutoScroll.findNextButton();
      return {
        sidebar: sidebar
          ? sidebar.items.map((item) => ({
              label: item.label,
              status: item.status,
              active: item.active,
            }))
          : null,
        nextText: next ? next.textContent.trim() : null,
        nextIsTopButton: next === window.top.document.getElementById("topNext"),
      };
    });

    assert.ok(result.sidebar, "parent sidebar was not found");
    assert.strictEqual(result.sidebar.length, 4);
    assert.strictEqual(result.sidebar[2].status, "checked");
    assert.strictEqual(result.sidebar[2].active, true);
    assert.strictEqual(result.nextText, "Next");
    assert.strictEqual(result.nextIsTopButton, true);

    console.log("Parent-frame sidebar/Next fallback test passed.");
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => {
  console.error(error);
  server.close();
  process.exit(1);
});
