const fs = require("fs");
const path = require("path");
const { chromium } = require("/home/agaseeyyy/.config/nvm/versions/node/v22.23.1/lib/node_modules/@playwright/mcp/node_modules/playwright-core");

const projectDir = "/home/agaseeyyy/Downloads/netacad-autoanswer-main";
const autoscrollSource = fs.readFileSync(path.join(projectDir, "autoscroll.js"), "utf8");
const chromeStub = fs.readFileSync(path.join(__dirname, "chrome-stub.js"), "utf8");

function buildMockHtml() {
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { margin: 0; font-family: Arial, sans-serif; }
    app-root { display: block; }
  </style>
</head>
<body>
  <app-root id="appRoot"></app-root>
  <script>
    const params = new URLSearchParams(location.search);
    const mode = params.get("case") || "checked";

    const appRoot = document.getElementById("appRoot");
    const appShadow = appRoot.attachShadow({ mode: "open" });
    appShadow.innerHTML = \`
      <style>
        .layout { display: flex; gap: 20px; padding: 20px; }
        page-view { display: block; width: 640px; height: 600px; overflow-y: auto; border: 1px solid #ccc; }
        .course-sidebar { width: 240px; height: 600px; overflow: auto; border: 1px solid #ccc; padding: 10px; box-sizing: border-box; }
        .course-sidebar ul { list-style: none; margin: 0; padding: 0; }
        .course-sidebar li { padding: 8px; border-bottom: 1px solid #eee; }
        .course-sidebar a { color: #222; text-decoration: none; }
      </style>
      <div class="layout">
        <page-view id="pageView"></page-view>
        <nav class="course-sidebar">
          <ul>
            <li class="completed"><a href="#">1.1 Introduction</a></li>
            <li class="completed"><a href="#">1.2 Basics</a></li>
            <li id="currentItem" class="active completed"><a href="#">1.3 Current Lesson</a></li>
            <li><a href="#">1.4 Next Lesson</a></li>
          </ul>
        </nav>
      </div>
    \`;

    const currentItem = appShadow.getElementById("currentItem");
    if (mode === "unchecked") {
      currentItem.className = "active incomplete";
    } else if (mode === "questions") {
      currentItem.className = "completed";
    } else if (mode === "unknown-active") {
      currentItem.className = "active";
    }

    const pageView = appShadow.getElementById("pageView");
    const pvShadow = pageView.attachShadow({ mode: "open" });
    pvShadow.innerHTML = \`
      <style>
        .content { padding: 24px; }
        .tall { height: 1500px; background: linear-gradient(#fff, #eef); }
        mcq-view { display: block; padding: 12px; border: 1px solid #ddd; margin: 12px 0; }
      </style>
      <div class="content">
        <h2 id="heading">Lesson 1</h2>
        <p>Lesson body text for the mock NetAcad page.</p>
        \${mode === "questions" ? "<mcq-view>Which answer is correct?</mcq-view>" : ""}
        <div class="tall"></div>
        \${mode === "no-next" ? "" : '<button id="next" type="button">Next</button>'}
      </div>
    \`;

    let nextClicks = 0;
    const nextButton = pvShadow.getElementById("next");
    if (nextButton && mode !== "no-change") {
      nextButton.addEventListener("click", () => {
        nextClicks += 1;
        window.__nextClicks = nextClicks;
        pvShadow.getElementById("heading").textContent = "Lesson " + (nextClicks + 1);
        pvShadow.querySelector(".content p").textContent =
          "Lesson body text for the mock NetAcad page, page " + (nextClicks + 1) + ".";
        pageView.scrollTop = 0;
      });
    }

    window.__nextClicks = 0;
  </script>
  <script>${chromeStub}</script>
</body>
</html>`;
}

async function runCase(browser, mode) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const htmlPath = path.join(__dirname, `mock-${mode}.html`);
  fs.writeFileSync(htmlPath, buildMockHtml());
  await page.goto(`file://${htmlPath}?case=${mode}`);
  await page.addScriptTag({ content: autoscrollSource });
  await page.waitForFunction(() => Boolean(window.netacadAutoScroll));

  const scan = await page.evaluate(() => {
    const sidebar = window.netacadAutoScroll.scanSidebar();
    return {
      sidebar: sidebar
        ? {
            knownCount: sidebar.knownCount,
            items: sidebar.items.map((item) => ({
              label: item.label,
              status: item.status,
              active: item.active,
            })),
          }
        : null,
      nextText: window.netacadAutoScroll.findNextButton()?.textContent?.trim() || null,
    };
  });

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

  const details = await page.evaluate(() => ({
    nextClicks: window.__nextClicks,
    messages: window.__messages
      .filter((message) => ["autoScrollPause", "autoScrollStatus"].includes(message.action))
      .map((message) => ({
        action: message.action,
        reason: message.reason || message.status?.reason,
        detail: message.detail || message.status?.detail,
        pageCount: message.status?.pageCount,
        paused: message.status?.paused,
      })),
    banner: Boolean(document.getElementById("netacad-autoscroll-host")),
  }));

  if (mode === "unchecked" && outcome.paused) {
    await page.evaluate(async () => {
      const item = document
        .getElementById("appRoot")
        .shadowRoot.getElementById("currentItem");
      item.className = "active completed";
      await window.netacadAutoScroll.resume();
    });
    details.resumed = await page
      .waitForFunction(
        () => {
          const state = window.netacadAutoScroll.getState();
          return state.pageCount >= 2 && !state.busy;
        },
        { timeout: 30000 },
      )
      .then(() => page.evaluate(() => window.netacadAutoScroll.getState()))
      .catch(async () => {
        const state = await page.evaluate(() => window.netacadAutoScroll.getState());
        return { ...state, timeout: true };
      });
  }

  await page.evaluate(() => window.netacadAutoScroll.stop());
  await page.close();

  return { mode, scan, outcome, details };
}

(async () => {
  const browser = await chromium.launch({
    executablePath:
      "/home/agaseeyyy/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    const results = [];
    for (const mode of ["checked", "unchecked", "unknown-active", "questions", "no-next", "no-change"]) {
      results.push(await runCase(browser, mode));
    }
    console.log(JSON.stringify(results, null, 2));
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
