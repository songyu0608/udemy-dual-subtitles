const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");
const scripts = require("../manifest.json").content_scripts[0].js;

let browser;
test.before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
});
test.after(() => browser?.close());

async function player(t) {
  const page = await browser.newPage({ offline: true });
  t.after(() => page.close());
  await page.clock.install({ time: new Date("2025-01-01T00:00:00Z") });
  await page.clock.pauseAt(new Date("2025-01-01T00:01:00Z"));
  await page.setContent(`
    <video width="800" height="450"></video>
    <span data-purpose="captions-cue-text" style="position:absolute;left:100px;top:360px">One</span>
  `);
  await page.evaluate(() => {
    window.calls = [];
    window.pending = [];
    Object.defineProperty(window, "Translator", {
      value: {
        create: async () => ({
          // Deliberately allow responses even after cancellation.
          translate(text, { signal } = {}) {
            calls.push(text);
            return new Promise((resolve, reject) => pending.push({ resolve, reject, signal }));
          }
        })
      }
    });
  });
  for (const file of scripts) {
    await page.addScriptTag({ path: path.join(__dirname, "..", file) });
  }
  const cue = page.locator("[data-purpose=captions-cue-text]");
  const overlay = page.locator("#udemy-dual-caption-overlay");
  const toggle = () => page.locator("#udemy-dual-caption-toggle").evaluate(el => el.click());
  await toggle();
  return {
    page, toggle,
    tick: ms => page.clock.runFor(ms),
    calls: () => page.evaluate(() => calls),
    change: text => cue.evaluate((el, value) => { el.textContent = value; }, text),
    async seekPaused(time, text) {
      const state = await cue.evaluate((el, { time, text }) => {
        const video = document.querySelector("video");
        // A source-less video stays paused and doesn't emit seek events itself.
        video.currentTime = time;
        video.dispatchEvent(new Event("seeking"));
        const next = el.cloneNode(false);
        next.textContent = text;
        el.replaceWith(next);
        video.dispatchEvent(new Event("seeked"));
        return { paused: video.paused, time: video.currentTime };
      }, { time, text });
      assert.deepEqual(state, { paused: true, time });
    },
    fail: () => page.evaluate(() => pending.shift().reject(new Error("temporary failure"))),
    complete: (text, index = 0) => page.evaluate(([value, i]) => {
      pending.splice(i, 1)[0].resolve(value);
    }, [text, index]),
    async original(text) {
      assert.equal(await cue.textContent(), text);
      assert.equal(await cue.isVisible(), true);
      assert.equal(await overlay.isVisible(), false);
    },
    async dual(text) {
      assert.equal(await overlay.isVisible(), true);
      assert.equal(await overlay.innerText(), text);
      assert.equal(await cue.isVisible(), false);
    }
  };
}

test("a transient failure keeps English visible until the delayed retry succeeds", async t => {
  const p = await player(t);
  await p.fail();
  await p.tick(450);
  assert.deepEqual(await p.calls(), ["One"]);
  await p.original("One");
  await p.tick(300);
  assert.deepEqual(await p.calls(), ["One", "One"]);
  await p.original("One");
  await p.complete("하나");
  await p.dual("One\n하나");
});

test("retries stop after a second failure and reset when a caption returns", async t => {
  const p = await player(t);
  await p.fail();
  await p.tick(750);
  assert.deepEqual(await p.calls(), ["One", "One"]);
  await p.fail();
  await p.tick(6000);
  assert.deepEqual(await p.calls(), ["One", "One"]);
  await p.original("One");
  await p.change("");
  await p.tick(150);
  await p.change("One");
  await p.tick(150);
  assert.deepEqual(await p.calls(), ["One", "One", "One"]);
  await p.complete("하나");
  await p.dual("One\n하나");
});

test("a late result cannot hide a new cue between polls or after stop", async t => {
  const p = await player(t);
  await p.change("Two");
  await p.complete("하나");
  await p.original("Two");
  await p.tick(150);
  assert.deepEqual(await p.calls(), ["One", "Two"]);
  await p.toggle();
  await p.complete("둘");
  await p.tick(1500);
  await p.original("Two");
});

test("a paused seek reuses a cached cue while another translation is pending", async t => {
  const p = await player(t);
  await p.complete("하나");
  await p.dual("One\n하나");
  await p.seekPaused(10, "Two");
  await p.tick(150);
  await p.original("Two");
  assert.deepEqual(await p.calls(), ["One", "Two"]);

  await p.seekPaused(0, "One");
  await p.tick(150);
  await p.dual("One\n하나");
  await p.complete("둘");
  await p.dual("One\n하나");

  await p.seekPaused(10, "Two");
  await p.tick(150);
  await p.dual("Two\n둘");
  assert.deepEqual(await p.calls(), ["One", "Two"]);
});

test("rapid paused seeks skip a superseded cue even between polls", async t => {
  const p = await player(t);
  await p.seekPaused(10, "Two");
  await p.tick(150);
  await p.original("Two");

  // One finishes after the player replaces Two, before the next poll.
  await p.seekPaused(20, "Three");
  await p.complete("하나");
  await p.original("Three");
  assert.deepEqual(await p.calls(), ["One", "Three"]);
  await p.complete("셋");
  await p.tick(600);
  await p.dual("Three\n셋");
  assert.deepEqual(await p.calls(), ["One", "Three"]);
});

test("a stopped request finishing last cannot poison the cache on a paused seek back", async t => {
  const p = await player(t);
  await p.toggle();
  await p.toggle();
  assert.deepEqual(await p.calls(), ["One", "One"]);
  await p.complete("하나", 1);
  await p.dual("One\n하나");
  await p.complete("stale");
  await p.dual("One\n하나");

  // Force a fresh cache lookup instead of checking only the current overlay.
  await p.seekPaused(10, "Two");
  await p.tick(150);
  await p.original("Two");
  await p.complete("둘");
  await p.dual("Two\n둘");
  await p.seekPaused(0, "One");
  await p.tick(150);
  await p.dual("One\n하나");
  assert.deepEqual(await p.calls(), ["One", "One", "Two"]);
});

test("changing captions and stopping both cancel pending retries", async t => {
  const p = await player(t);
  await p.fail();
  await p.change("Two");
  await p.tick(900);
  assert.deepEqual(await p.calls(), ["One", "Two"]);
  await p.fail();
  await p.toggle();
  await p.tick(1500);
  await p.original("Two");
  assert.deepEqual(await p.calls(), ["One", "Two"]);
  await p.toggle();
  await p.complete("둘");
  await p.dual("Two\n둘");
});

test("blank translations don't hide English or poison the cache", async t => {
  const p = await player(t);
  await p.complete("   ");
  await p.original("One");
  await p.tick(750);
  assert.deepEqual(await p.calls(), ["One", "One"]);
  await p.complete("하나");
  await p.dual("One\n하나");
});

test("video-only fullscreen releases the source and restores the overlay on exit", async t => {
  const p = await player(t);
  await p.complete("하나");
  await p.dual("One\n하나");
  await p.page.evaluate(() => document.querySelector("video").requestFullscreen());
  await p.tick(150);
  assert.equal(await p.page.evaluate(() => document.fullscreenElement?.tagName), "VIDEO");
  assert.equal(await p.page.evaluate(() => document.documentElement.classList
    .contains("udemy-dual-caption-hide-source")), false);
  assert.equal(await p.page.locator("#udemy-dual-caption-overlay").isVisible(), false);
  await p.page.evaluate(() => document.exitFullscreen());
  await p.tick(150);
  await p.dual("One\n하나");
  assert.deepEqual(await p.calls(), ["One"]);
});

test("bundled terms survive a retry and the successful result is reused", async t => {
  const p = await player(t);
  await p.complete("하나");
  await p.change("Use AWS Lambda");
  await p.tick(150);
  await p.fail();
  await p.tick(750);
  await p.original("Use AWS Lambda");
  await p.complete("[[0]] 사용");
  await p.dual("Use AWS Lambda\nAWS Lambda 사용");
  await p.toggle();
  await p.toggle();
  await p.dual("Use AWS Lambda\nAWS Lambda 사용");
  assert.deepEqual(await p.calls(), ["One", "Use [[0]]", "Use [[0]]"]);
});

test("restart translates a new caption while the previous request is stalled", async t => {
  const p = await player(t);
  await p.toggle();
  await p.change("Two");
  await p.toggle();
  await p.tick(1500);
  assert.deepEqual(await p.calls(), ["One", "Two"]);
  assert.equal(await p.page.evaluate(() => pending[0].signal?.aborted), true);
  await p.complete("둘", 1);
  await p.dual("Two\n둘");
  await p.complete("stale");
  await p.dual("Two\n둘");
  await p.change("One");
  await p.tick(150);
  await p.original("One");
  assert.deepEqual(await p.calls(), ["One", "Two", "One"]);
});

test("restarting the same caption isolates the new request from late success", async t => {
  const p = await player(t);
  await p.toggle();
  await p.toggle();
  assert.deepEqual(await p.calls(), ["One", "One"]);
  await p.complete("stale");
  await p.tick(900);
  await p.original("One");
  assert.deepEqual(await p.calls(), ["One", "One"]);
  await p.complete("하나");
  await p.dual("One\n하나");
});

test("a late rejection cannot unlock another session's pending translation", async t => {
  const p = await player(t);
  await p.toggle();
  await p.change("Two");
  await p.toggle();
  assert.deepEqual(await p.calls(), ["One", "Two"]);
  await p.fail();
  await p.change("Three");
  await p.tick(900);
  await p.original("Three");
  assert.deepEqual(await p.calls(), ["One", "Two"]);
  await p.complete("둘");
  assert.deepEqual(await p.calls(), ["One", "Two", "Three"]);
  await p.complete("셋");
  await p.dual("Three\n셋");
});

test("a stopped dictionary request cannot start a plain translation fallback", async t => {
  const p = await player(t);
  await p.complete("하나");
  await p.change("Use AWS Lambda");
  await p.tick(150);
  await p.toggle();
  await p.change("Two");
  await p.toggle();
  await p.complete("missing placeholder");
  assert.deepEqual(await p.calls(), ["One", "Use [[0]]", "Two"]);
  await p.complete("둘");
  await p.dual("Two\n둘");
});
