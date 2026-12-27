import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import test, { after, before } from "node:test";
import { chromium } from "playwright-core";
import { collectComponents } from "../scripts/license-data.mjs";

const root = resolve("dist");
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
let browser;

before(async () => {
  // Use the installed Edge on Windows, or a CI-provided Chromium binary.
  const executablePath = process.env.GRAW_BROWSER;
  browser = await chromium.launch(executablePath ? { executablePath } : { channel: "msedge" });
});
after(async () => browser?.close());

// Exercise built React, CSS and the Tauri JS bindings. Only the native boundary is stubbed.
async function openApp(t, language = "zh-CN") {
  const page = await browser.newPage({ viewport: { width: 960, height: 680 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  await page.route("**/*", (route) => {
    const { hostname, pathname } = new URL(route.request().url());
    const file = resolve(root, `.${pathname === "/" ? "/index.html" : pathname}`);
    if (hostname !== "app.test" || !file.startsWith(root + sep)) return route.abort();
    return route.fulfill({ path: file });
  });
  await page.addInitScript((lang) => {
    if (!localStorage.getItem("graw-language")) localStorage.setItem("graw-language", lang);
    const calls = [];
    window.calls = calls;
    const callbacks = new Map();
    let serial = 0;
    window.target = { outputPath: "sample.txt.raw", mode: "create" };
    window.__TAURI_INTERNALS__ = {
      transformCallback(cb) {
        callbacks.set(++serial, cb);
        return serial;
      },
      unregisterCallback(id) {
        callbacks.delete(id);
      },
      async invoke(cmd, args) {
        calls.push({ cmd, args: JSON.parse(JSON.stringify(args)) });
        switch (cmd) {
          case "calculate_layout":
            return {};
          case "plugin:dialog|save":
            return window.selected ?? "sample.txt";
          case "prepare_output":
            return window.target;
          case "plugin:dialog|message":
            return window.answer ?? "Cancel";
          case "cancel_generation":
            return true;
          case "generate_raw": {
            if (window.fail) throw window.fail;
            const { onProgress, request } = args;
            const result = {
              outputPath: request.outputPath,
              totalBytes: 2592000,
              elapsedMs: 10,
            };
            if (!window.delay) return result;
            return new Promise((resolve, reject) => {
              let index = 0;
              window.run = {
                send(stage) {
                  callbacks.get(onProgress.id)({
                    index: index++,
                    message: {
                      stage,
                      bytesWritten: 100,
                      totalBytes: 2592000,
                      currentFrame: 1,
                      frameCount: 1,
                      elapsedMs: 1,
                    },
                  });
                },
                complete() {
                  resolve(result);
                },
                cancel() {
                  reject({ code: "generation_cancelled" });
                },
              };
              window.run.send("pixels");
            });
          }
          default:
            throw Error(`Unexpected command ${cmd}`);
        }
      },
    };
  }, language);
  await page.goto("https://app.test/");
  await page.waitForSelector("#width");
  return page;
}

test("blank draft, range validation and completed feedback recover together", async (t) => {
  const page = await openApp(t);
  await page.click(".generate-button");
  await page.waitForSelector(".state-completed");
  await page.fill("#width", "");
  assert.equal(await page.isDisabled(".generate-button"), true);
  assert.equal(await page.locator(".secondary-button").count(), 0);
  await page.press("#width", "Tab");
  assert.equal(await page.inputValue("#width"), "1920");
  assert.ok(await page.isEnabled(".generate-button"));
  assert.ok(await page.isVisible(".size-hero"));
  await page.fill("#width", "1000001");
  assert.match(await page.textContent(".status-copy"), /1000000/);
  await page.fill("#height", "");
  await page.press("#height", "Tab");
  assert.equal(await page.isDisabled(".generate-button"), true);
  assert.equal(await page.getAttribute("#width", "aria-invalid"), "true");
  await page.fill("#width", "1920");
  await page.fill("#row-fill", "256");
  assert.match(await page.textContent(".status-copy"), /行末填充 · 请输入 0–255 的整数/);
  assert.equal(await page.getAttribute("#row-fill", "title"), "请输入 0–255 的整数");
});

test("inactive fields cannot block or corrupt a generation request", async (t) => {
  const page = await openApp(t);
  await page.fill("#pixel-r", "1024");
  assert.ok(await page.isDisabled(".generate-button"));
  await page.selectOption("#cfa", "mono");
  assert.ok(await page.isEnabled(".generate-button"));
  await page.selectOption("#cfa", "rggb");
  assert.equal(await page.inputValue("#pixel-r"), "1024");
  await page.selectOption("#pattern", "black");
  assert.ok(await page.isEnabled(".generate-button"));
  for (const [pattern, id, bad] of [
    ["graySteps", "#gray-steps", "65536"],
    ["checkerboard", "#checker-size", "4294967296"],
    ["randomNoise", "#noise-seed", "9".repeat(350)],
  ]) {
    await page.selectOption("#pattern", pattern);
    await page.fill(id, bad);
    assert.ok(await page.isDisabled(".generate-button"));
  }
  await page.selectOption("#pattern", "white");
  await page.click(".generate-button");
  await page.waitForSelector(".state-completed");
  const calls = await page.evaluate(() => window.calls);
  const config = calls.find((c) => c.cmd === "generate_raw").args.request.config;
  assert.deepEqual(config, calls.find((c) => c.cmd === "calculate_layout").args.config);
  assert.equal(config.testPattern, "white");
  assert.deepEqual(
    [config.pixelValues.r, config.graySteps, config.checkerSize, config.noiseSeed],
    [0, 2, 1, 0],
  );
  await page.selectOption("#pattern", "graySteps");
  assert.equal(await page.inputValue("#gray-steps"), "65536");
});

test("only a confirmed final filename may replace an existing file", async (t) => {
  const p = await openApp(t);
  await p.evaluate(() => {
    window.target.mode = "confirmOverwrite";
  });
  await p.click(".generate-button");
  await p.waitForSelector(".state-idle");
  let calls = await p.evaluate(() => window.calls);
  assert.match(
    calls.find((c) => c.cmd === "plugin:dialog|message").args.message,
    /sample\.txt\.raw/,
  );
  assert.equal(calls.filter((c) => c.cmd === "generate_raw").length, 0);

  for (const [mode, overwrite, count] of [
    ["confirmOverwrite", true, 1],
    ["nativeConfirmed", true, 0],
    ["create", false, 0],
  ]) {
    await p.evaluate((mode) => {
      window.calls.length = 0;
      window.target.mode = mode;
      window.selected = mode === "nativeConfirmed" ? window.target.outputPath : "sample.txt";
      window.answer = "替换";
    }, mode);
    await p.click(".generate-button");
    await p.waitForFunction(() => window.calls.some((c) => c.cmd === "generate_raw"));
    await p.waitForSelector(".state-completed");
    calls = await p.evaluate(() => window.calls);
    assert.equal(calls.filter((c) => c.cmd === "plugin:dialog|message").length, count);
    const { request } = calls.find((c) => c.cmd === "generate_raw").args;
    assert.equal(request.overwrite, overwrite);
    assert.equal(request.outputPath, "sample.txt.raw");
  }
});

test("cancellation is scoped to writing and a late progress event cannot replace a result", async (t) => {
  const p = await openApp(t);
  await p.evaluate(() => {
    window.delay = true;
  });
  await p.click(".generate-button");
  await p.click(".cancel-button");
  await p.waitForSelector(".state-cancelling");
  assert.ok(await p.isDisabled(".cancel-button"));
  await p.evaluate(() => {
    window.previous = window.run;
    window.run.cancel();
  });
  await p.waitForSelector(".state-cancelled");
  await p.click(".generate-button");
  await p.waitForSelector(".state-writing .progress-area");
  await p.evaluate(() => window.previous.send("finalizing"));
  assert.ok(await p.isEnabled(".cancel-button"));
  await p.evaluate(() => window.run.send("finalizing"));
  await p.waitForSelector(".state-committing");
  assert.ok(await p.isDisabled(".cancel-button"));
  await p.evaluate(() => window.run.complete());
  await p.waitForSelector(".state-completed");
  await p.evaluate(() => window.run.send("pixels"));
  assert.equal(await p.locator(".progress-area").count(), 0);
  assert.ok(await p.isVisible(".secondary-button"));
});

test("operating system details remain accessible under a localized error", async (t) => {
  const p = await openApp(t, "en-US");
  await p.evaluate(() => {
    window.fail = { code: "commitOutput", detail: `${"diagnostic ".repeat(80)}THE END` };
  });
  await p.click(".generate-button");
  await p.waitForSelector(".state-failed");
  assert.match(await p.textContent(".status-detail"), /Cannot save/);
  await p.click(".status-detail");
  const last = await p.evaluate(() => window.calls.at(-1));
  assert.equal(last.cmd, "plugin:dialog|message");
  assert.match(last.args.message, /THE END$/);
});

test("About keeps keyboard focus, supports nested Escape and shows the build version", async (t) => {
  const p = await openApp(t);
  await p.click(".toolbar > button");
  await p.waitForSelector("dialog[open]");
  assert.equal(await p.locator(".about-heading span").textContent(), `V${version}`);
  assert.equal(await p.locator(".about-facts strong").first().textContent(), `V${version}`);
  for (const key of ["Tab", "Tab", "Shift+Tab"]) {
    await p.keyboard.press(key);
    assert.ok(await p.evaluate(() => document.activeElement.closest("dialog") !== null));
  }
  await p.click(".license-entry");
  await p.waitForSelector(".license-list");
  const entries = await p.locator(".license-row").evaluateAll((rows) =>
    rows.map((row) => [...row.children].map((cell) => cell.textContent)),
  );
  const expected = collectComponents(process.cwd()).map(({ name, version, ecosystem, license }) =>
    [name, version, ecosystem, license],
  );
  assert.deepEqual(entries, expected);
  await p.keyboard.press("Escape");
  await p.waitForSelector(".about-overview");
  await p.keyboard.press("Escape");
  await p.waitForSelector("dialog", { state: "detached" });
  assert.ok(await p.evaluate(() => document.activeElement.matches(".toolbar > button")));
});

test("reading sizes keep controls visible and metrics aligned in both languages", async (t) => {
  const p = await openApp(t);
  assert.equal(await p.locator("#pattern optgroup").count(), 2);
  assert.equal(await p.locator('.pattern-banner[role="img"]').textContent(), "");
  assert.equal(
    await p.locator(".pattern-banner").evaluate((e) => getComputedStyle(e).boxShadow),
    "none",
  );
  for (const [width, height] of [
    [860, 600],
    [960, 680],
    [1920, 1080],
  ]) {
    await p.setViewportSize({ width, height });
    for (const language of ["zh-CN", "en-US"])
      for (const font of ["standard", "comfortable", "large"]) {
        await p.evaluate(
          ({ language, font }) => {
            localStorage.setItem("graw-language", language);
            localStorage.setItem("graw-font-size", font);
          },
          { language, font },
        );
        await p.reload();
        await p.waitForFunction(
          ({ language, font }) =>
            document.documentElement.lang === language &&
            document.documentElement.dataset.fontSize === font,
          { language, font },
        );
        const metrics = await p
          .locator(".metric")
          .evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().top));
        assert.equal(metrics.length, 4);
        assert.equal(new Set(metrics).size, 1);
        for (const r of ["1023", "1024"]) {
          await p.fill("#pixel-r", r);
          const hidden = await p.evaluate(() =>
            [...document.querySelectorAll(".card input,.card select")]
              .filter((input) => {
                const b = input.getBoundingClientRect();
                const card = input.closest(".card").getBoundingClientRect();
                return (
                  b.top < card.top ||
                  b.bottom > card.bottom + 0.5 ||
                  b.left < card.left ||
                  b.right > card.right + 0.5 ||
                  document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) !== input
                );
              })
              .map((input) => input.id),
          );
          assert.deepEqual(hidden, [], JSON.stringify({ width, language, font, r }));
        }
      }
  }
});

test("CFA samples and the Mono fallback match the selected pattern", async (t) => {
  const p = await openApp(t);
  const matrices = {
    rggb: ["R", "Gr", "Gb", "B"],
    grbg: ["Gr", "R", "B", "Gb"],
    gbrg: ["Gb", "B", "R", "Gr"],
    bggr: ["B", "Gb", "Gr", "R"],
  };
  for (const [cfa, expected] of Object.entries(matrices)) {
    await p.selectOption("#cfa", cfa);
    assert.deepEqual(await p.locator(".cfa-cell").allTextContents(), expected);
    await p.selectOption("#cfa", `quad${cfa[0].toUpperCase()}${cfa.slice(1)}`);
    assert.deepEqual(
      await p.locator(".cfa-cell").allTextContents(),
      Array.from(
        { length: 16 },
        (_, i) => expected[Math.floor(i / 8) * 2 + Math.floor((i % 4) / 2)],
      ),
    );
  }
  await p.selectOption("#pattern", "colorBars");
  await p.selectOption("#cfa", "mono");
  assert.equal(await p.inputValue("#pattern"), "graySteps");
  assert.equal(await p.locator("#pattern optgroup").count(), 1);
  assert.deepEqual(await p.locator(".cfa-cell").allTextContents(), ["M"]);
});

test("old theme choices migrate and the toolbar returns focus to its trigger", async (t) => {
  const p = await openApp(t);
  await p.evaluate(() => {
    localStorage.removeItem("graw-theme-v2");
    localStorage.setItem("graw-theme", "dark");
    localStorage.setItem("graw-palette", "violet");
  });
  await p.reload();
  await p.waitForSelector("html[data-theme='obsidian-violet']");
  const toggle = p.locator(".toolbar-menu:nth-child(2) > button");
  await toggle.click();
  assert.equal(await p.locator(".theme-grid button").count(), 6);
  await p.keyboard.press("Tab");
  await p.keyboard.press("Escape");
  assert.ok(await toggle.evaluate((e) => e === document.activeElement));
  await toggle.click();
  await p.locator(".theme-grid button").last().click();
  await p.waitForSelector("html[data-theme='clear-sky']");
  assert.ok(await toggle.evaluate((e) => e === document.activeElement));
  await p.reload();
  await p.waitForSelector("html[data-theme='clear-sky']");
});
