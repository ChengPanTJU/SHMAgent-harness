// Run after building. The default test uses an offline context and no project credentials.
const assert = require("node:assert/strict"),
  { chromium } = require("playwright-core"),
  fs = require("node:fs"),
  path = require("node:path"),
  { pathToFileURL } = require("node:url");
(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || undefined,
    channel: process.env.CHROME_PATH ? undefined : "chrome",
  });
  const folder = ".test-output";
  fs.mkdirSync(folder, { recursive: true });
  try {
    const local = !!process.env.SHM_TEST_LOCAL;
    const url = local ? "http://127.0.0.1:18765/" : pathToFileURL(path.resolve("index.html")).href;
    const page = await browser.newPage({
      viewport: { width: 1440, height: 910 },
      offline: !local,
      locale: "zh-CN",
      acceptDownloads: true,
    });
    page.setDefaultTimeout(3800);
    const errors = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message, e.stack?.split("\n").slice(0, 3));
    });
    page.on("console", (e) => {
      if (e.type() === "error") {
        errors.push(e.text());
        console.error(e.text().slice(0, 150));
      }
    });
    page.on("request", (r) => {
      if (/^https?:/.test(r.url()) && !r.url().startsWith("http://127.0.0.1:18765/"))
        errors.push("External request");
    });
    const click = async (s) => page.locator(s).first().click(),
      act = (k, id) => '[data-act="' + k + '"]' + (id === undefined ? "" : '[data-id="' + id + '"]');
    const text = async (s) => page.locator(s).innerText(),
      shot = async (label) =>
        page.screenshot({ path: folder + "/" + label + ".png", animations: "disabled" });
    const ready = async () =>
      page.waitForSelector("#running[hidden]", { state: "attached", timeout: local ? 96000 : 8000 });
    const send = async (q) => {
      await page.fill("#question", q);
      await click("#send");
      await ready();
    };
    const upload = async (items) => {
      await page
        .locator("#upload")
        .setInputFiles(items.map(([name, t]) => ({ name, mimeType: "text/csv", buffer: Buffer.from(t) })));
    };
    await page.goto(url);
    if (errors.length) throw Error(errors.join(","));
    await page.waitForSelector(".starts");
    await shot("desktop");
    if (!local) {
      for (const [width, height] of [
        [390, 844],
        [320, 620],
        [768, 960],
        [920, 680],
        [1101, 768],
        [1280, 720],
      ]) {
        await page.setViewportSize({ width, height });
        await shot("home-" + width);
        const overs = await page.evaluate(() =>
          [
            ...document.querySelectorAll(
              "body,.app,main,header,.board,.chat,.work,#right,.starts,.composer,.welcome,.bottom,.headerRight,.data,.stats,.readings",
            ),
          ]
            .filter((x) => x.clientWidth && x.clientWidth + 2 < x.scrollWidth)
            .map((x) => x.className || x.id),
        );
        assert.deepEqual(overs, [], width + "px " + String(overs));
      }
      await page.setViewportSize({ width: 1440, height: 910 });
    }
    if (process.env.SHM_PREVIEW) return;
    await click(act("start", 0));
    await ready();
    await shot("result");
    assert.match(await text("#messages"), /15:00 的 7.15/);
    await send("请排除刚才那个峰值，重新计算剩余有效读数的平均值，只告诉我均值和样本量。");
    assert.match(await text(".turn.current"), /1.358.*22/);
    await shot("follow");
    if (local) {
      await click(".turn.current .process summary");
      assert.match(await text(".turn.current"), /Python 独立复算/);
      await click("#engine");
      await click(act("engine", "ollama"));
      await send("请还原上次排除的数值，找出读数最高的时刻。");
      await shot("qwen");
      const dump = await text(".turn.current");
      console.log(dump.slice(0, 420));
      assert.match(dump, /qwen3:8b/i);
      assert.match(dump, /7.15/);
      assert.deepEqual(errors, []);
      console.log("Local Qwen3 + Python OK");
      return;
    }
    await click("#turn0 " + act("restoreTurn"));
    assert.match(await text("#right"), /7.15/);
    await click("#turn1 " + act("restoreTurn"));
    assert.match(await text("#right"), /1.358/);
    await click(act("files"));
    for (let j = 0; j < 5; j++) {
      const wait = page.waitForEvent("download");
      await click(act("export", "1-" + j));
      const file = await wait,
        name = file.suggestedFilename();
      const dest = folder + "/" + name;
      await file.saveAs(dest);
      const txt = fs.readFileSync(dest, "utf8");
      if (j === 0) assert.match(txt, /15:00,7.15,excluded/);
      if (j === 1) assert.match(txt, /<svg/);
      if (j === 2) assert.match(txt, /1.358/);
      if (j === 3) assert.match(txt, /样本核对/);
      if (j === 4) assert.match(txt, /def verify/);
    }
    await click(act("close"));
    await click(".viewTabs " + act("view", "chart"));
    await click(act("prevPoint"));
    await click(act("missing"));
    await click("#turn0 " + act("evidence", "0-15"));
    await click(act("judge", 15));
    await click(act("normal"));
    await ready();
    assert.match(await text(".turn.current"), /已标记正常/);
    await click(act("mode", "week"));
    await click(act("start", 0));
    await ready();
    await shot("week");
    assert.match(await text(".turn.current"), /166 对/);
    assert.match(await text(".turn.current"), /D5 10:00/);
    await click(act("mode", "event"));
    await click(act("start", 0));
    await ready();
    await shot("event");
    assert.match(await text(".turn.current"), /3.5 Hz/);
    await click(act("window"));
    await page.fill("#eStart", "231");
    await click(act("setRange"));
    await ready();
    assert.match(await text(".turn.current"), /4.60s/);
    await click(act("eval"));
    await click(act("bench"));
    await page.waitForSelector("#benchResults h3", { timeout: 18000 });
    await shot("bench");
    assert.match(await text("#benchResults"), /12 \/ 12/);
    await click(act("close"));
    await page.setViewportSize({ width: 390, height: 844 });
    await click("#mobileTabs " + act("view", "chart"));
    await shot("mobile-chart");
    await upload([
      ["a.csv", "time,A\n1,4\n2,6\n3,8\n4,10"],
      ["b.csv", "time,B\n1,1\n2,2\n3,3\n4,4"],
    ]);
    await page.waitForSelector("#question:focus");
    await send("计算相关性");
    assert.match(await text(".turn.current"), /相关系数为 1/);
    await shot("mobile-answer");
    await send("计算均值");
    assert.match(await text(".turn.current"), /均值 7/);
    await upload([["bad.csv", "time,value\n1,7\n1,5"]]);
    await page.waitForSelector("dialog[open]");
    assert.match(await text("#modalInner"), /重复/);
    await click(act("close"));
    await click("#mobileTabs " + act("view", "report"));
    await shot("mobile-report");
    await click("#mobileTabs " + act("talk"));
    await click(".current " + act("feedback"));
    await page.fill("#comment", "<img src=x onerror=1>");
    await click(act("saveNote"));
    assert.equal(await page.locator(".remark img").count(), 0);
    await click("header " + act("menu"));
    await click(act("records"));
    await page.fill("#search", "峰值");
    await click("#recordRows button:visible");
    assert.match(await text("#right"), /综合报告/);
    await page.reload();
    await page.waitForSelector(".starts");
    assert.equal(await page.locator(".turn").count(), 0);
    assert.deepEqual(errors, []);
    console.log("Offline UI smoke passed");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
