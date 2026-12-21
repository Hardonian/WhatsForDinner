import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { preview } from "vite";
import { chromium } from "playwright";

const server = await preview({
  preview: { host: "127.0.0.1", port: 4198, strictPort: true },
});
const url = "http://127.0.0.1:4198";
let browser;
try {
  browser = await chromium
    .launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] })
    .catch(() => chromium.launch({ args: ["--enable-unsafe-swiftshader"] }));
  console.log("Browser", browser.version());
  const page = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.setDefaultTimeout(6500);
  const click = (name) =>
    page
      .getByRole("button", { name, exact: typeof name === "string" })
      .first()
      .click();
  const capture = async (name, loc = page) => {
    if (process.env.CAPTURE)
      await loc.screenshot({
        path: "test-results/hearthline/sky/" + name + ".png",
      });
  };
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) =>
      raf((t) => cb(window.slow ? t * 3 : t));
    // Count actual billboard draws on the morning shelf. Two are fixed
    // glow layers and the rest are dust and steam with no stamps equipped.
    const gl = WebGL2RenderingContext.prototype;
    const clear = gl.clear;
    const draw = gl.drawElements;
    gl.clear = function (...args) {
      window.quads = 0;
      return clear.apply(this, args);
    };
    gl.drawElements = function (...args) {
      if (args[1] === 6) window.quads++;
      return draw.apply(this, args);
    };
    window.vibes = [];
    Object.defineProperty(navigator, "vibrate", {
      value: (pattern) => window.vibes.push(pattern),
    });
    window.sounds = [];
    const Base = window.AudioContext;
    window.AudioContext = class extends Base {
      constructor() {
        super();
        window.ctx = this;
      }
      createOscillator() {
        window.sounds.push("tone");
        return super.createOscillator();
      }
      createBufferSource() {
        const node = super.createBufferSource();
        node.onended = () => window.sounds.push("end");
        window.sounds.push("noise");
        return node;
      }
    };
  });
  await page.goto(url);
  await page.locator(".diorama[data-ready]").waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  assert.equal(
    await page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .some((r) => /hearthAudio|PlatingStudio/.test(r.name)),
    ),
    false,
  );
  await page.context().setOffline(true);
  await click("Kitchen sound");
  await page.locator(".diorama").tap();
  await page.waitForFunction(() => window.sounds.includes("noise"));
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      value: true,
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForFunction(() => window.ctx.state === "suspended");
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForFunction(() => window.ctx.state === "running");
  await click(/Pin to Fridge Board|Pinned ·/);
  await click("Mon");
  await click("Fri");
  await page.locator(".fridge summary").click();
  await page.locator(".fridge").scrollIntoViewIfNeeded();
  await capture("week", page.locator(".fridge"));
  await click("Sync Week to Shop");
  await page.getByText("Week synced to Shop.").waitFor();
  const list = () =>
    page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("wfd_mvp_v1:mock_state")).lists[0]
          .items,
    );
  const items = await list();
  await click("Sync Week to Shop");
  assert.deepEqual(await list(), items);
  await click(/Dinner Duel/);
  await click("4");
  await click("Spice Fiend");
  await click(/^soy$/i);
  await click("Plum");
  await click(/^asian$/i);
  await capture("flavor", page.locator(".stage"));
  await click("Start Duel");
  for (let player = 1; player <= 4; player++) {
    if (player > 1) await click("Player " + player + " ready");
    for (let i = 0; i < (player === 4 ? 1 : 5); i++) {
      const dish = await page.locator(".vote").innerText();
      assert.doesNotMatch(dish, /soy|tofu/i);
      await click("Yes");
    }
    if (player < 4) assert.equal(await page.locator(".showtime").count(), 0);
  }
  await page.locator(".showtime .diorama[data-ready]").waitFor();
  await capture("showtime");
  assert.deepEqual(
    await page.evaluate(() => window.vibes.at(-1)),
    [14, 40, 20],
  );
  await click(/Pin to Fridge Board|Pinned ·/);
  await click("Tue");
  await click("Let’s Cook This");
  await click(/Start Focus/);
  await click(/Rain sounds/);
  await page.waitForFunction(
    () => window.sounds.filter((s) => s === "noise").length >= 2,
  );
  await click(/5:00 Start/);
  await page.evaluate(() => {
    const now = Date.now;
    Date.now = () => now() + 272000;
  });
  await page.locator(".buddy.hurry").waitFor();
  await capture("hurry");
  while (
    await page
      .locator("dialog")
      .getByRole("button", { name: "Next step" })
      .count()
  )
    await click("Next step");
  await click("Mark Cooked!");
  await page.locator(".studio canvas").waitFor();
  await page.waitForFunction(
    () => window.sounds.filter((s) => s === "end").length >= 2,
  );
  for (const [i, value] of ["3", "3", "2"].entries())
    await page.locator(".studio select").nth(i).selectOption(value);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "canShare", {
      value: () => true,
      configurable: true,
    });
    Object.defineProperty(navigator, "share", {
      value: async (payload) => {
        window.shared = payload.files[0].type;
      },
    });
  });
  await click("Share");
  assert.equal(await page.evaluate(() => window.shared), "image/png");
  await page.evaluate(() =>
    Object.defineProperty(navigator, "canShare", { value: () => false }),
  );
  const download = page.waitForEvent("download");
  await click("Share");
  const data = await readFile(await (await download).path());
  assert.equal(data.toString("hex", 0, 8), "89504e470d0a1a0a");
  assert.deepEqual(
    [data.readUInt32BE(16), data.readUInt32BE(20)],
    [1800, 1200],
  );
  await capture("plate", page.locator(".studio"));
  await click("View Passport");
  await page.getByText("Passport favorites").click();
  await page.locator(".fridge .pin-meal button").first().click();
  await click("Wed");
  await page.getByText("Passport favorites").click();
  await click("Try with my pantry");
  await click("Back");
  await click(/Pin to Fridge Board|Pinned ·/);
  await click("Sun");
  await page.context().setOffline(false);
  console.log(
    "Offline audio, sync, squad, Focus, PNG and Passport pin passed.",
  );
  const key = "wfd_mvp_v1:hearthline";
  const saved = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    key,
  );
  assert.deepEqual(Object.keys(saved.pins).sort(), [
    "Fri",
    "Mon",
    "Sun",
    "Tue",
    "Wed",
  ]);
  assert.equal(saved.cards[3].allergies[0], "soy");
  assert.equal(saved.plating.glaze, 3);
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    for (const theme of ["light", "dark"]) {
      const counter = [360, 390, 430].indexOf(width);
      await page.evaluate(
        ({ key, saved, theme, counter }) =>
          localStorage.setItem(
            key,
            JSON.stringify({
              ...saved,
              theme,
              counter,
              stamps: [
                "15-Min Sprint",
                "Pantry Rescue",
                "Sauce Weaver",
                "Global Nomad",
                "Duel Champion",
              ],
              outfit: counter + 1,
            }),
          ),
        { key, saved, theme, counter },
      );
      await page.reload();
      await page.locator(".diorama[data-ready]").waitFor();
      await page.waitForTimeout(450);
      assert.ok(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            document.querySelector(".actions button").getBoundingClientRect()
              .bottom <=
              document.querySelector(".dock").getBoundingClientRect().top,
        ),
      );
      await capture("sky" + width + theme);
    }
  }
  const scene = page.locator(".diorama");
  const bounds = await scene.boundingBox();
  for (const x of [0.1, 0.82, 0.255, 0.704, 0.938])
    await scene.tap({
      position: { x: bounds.width * x, y: bounds.height * 0.74 },
    });
  await page.waitForFunction(() => window.sounds.length >= 10);
  assert.equal(
    await page.evaluate(
      () => window.sounds.filter((s) => s === "noise").length,
    ),
    0,
  );
  await page.evaluate((k) => {
    const box = JSON.parse(localStorage.getItem(k));
    localStorage.setItem(
      k,
      JSON.stringify({ ...box, counter: 0, stamps: [], outfit: 0, expiry: {} }),
    );
  }, key);
  await page.reload();
  await page.locator(".diorama[data-ready]").waitFor();
  const full = await page.evaluate(() => window.quads - 2);
  assert.equal(full, 38);
  await page.evaluate(() => (window.slow = true));
  await page.locator('.diorama[data-budget="half"]').waitFor();
  const reduced = await page.evaluate(() => window.quads - 2);
  assert.equal(reduced, full / 2);
  console.log("Actual dust and steam draws", full, "→", reduced);
  console.log(
    "Six layouts, five prop taps and induced sustained slow frames → half budget passed.",
  );
  await click("Open settings and privacy");
  await click("Delete All My Data");
  await click("Yes, Delete Everything");
  await page.getByText("0 items", { exact: true }).waitFor();
  assert.equal(await page.evaluate((k) => localStorage.getItem(k), key), null);
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.httpServer.close();
}
