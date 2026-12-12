// With Playwright and Chromium installed: node --test tests/fullscreen.test.cjs
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");
const scripts = require("../manifest.json").content_scripts[0].js;

for (const initial of ["player", "normal"]) {
  test(`subtitle controls starting in ${initial} mode`, async t => {
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    t.after(() => browser.close());
    const page = await browser.newPage({ offline: true });
    page.setDefaultTimeout(3000);
    await page.setContent(`
      <section>
        <video width="800" height="450"></video>
        <span data-purpose="captions-cue-text"
              style="position:absolute;left:100px;top:360px">One</span>
        <button id="screen" onclick="document.fullscreenElement
          ? document.exitFullscreen() : this.parentElement.requestFullscreen()">Screen</button>
      </section>
      <script>
        Object.defineProperty(window, "Translator", {
          value: { create: async () => ({ translate: async () => "하나" }) }
        });
        document.addEventListener("fullscreenchange", () => {
          document.body.dataset.mode = document.fullscreenElement ? "player" : "normal";
        });
      </script>`);

    // Wait for the actual event, including when it precedes script injection.
    async function switchTo(mode) {
      await page.locator("#screen").click();
      await page.locator(`body[data-mode="${mode}"]`).waitFor();
    }
    if (initial === "player") await switchTo("player");
    for (const file of scripts) {
      await page.addScriptTag({ path: path.join(__dirname, "..", file) });
    }

    const toggle = page.locator("#udemy-dual-caption-toggle");
    const overlay = page.locator("#udemy-dual-caption-overlay");
    const cue = page.locator("[data-purpose=captions-cue-text]");
    async function checkDual() {
      await overlay.waitFor({ state: "visible" });
      assert.equal(await overlay.innerText(), "One\n하나");
      assert.equal(await cue.isVisible(), false);
      for (const control of [toggle, overlay]) {
        assert.ok(await control.evaluate(el =>
          el.parentElement === (document.fullscreenElement || document.body)));
      }
    }

    await toggle.click();
    await checkDual();
    await switchTo(initial === "player" ? "normal" : "player");
    await checkDual();
    await toggle.click();
    assert.equal(await cue.isVisible(), true);
    assert.equal(await overlay.isVisible(), false);
    await toggle.click();
    await checkDual();
    await switchTo(initial);
    await checkDual();
    await toggle.click();
    assert.equal(await cue.isVisible(), true);
    assert.equal(await overlay.isVisible(), false);
  });
}
