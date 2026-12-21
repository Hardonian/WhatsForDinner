import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";

const server = await preview({
  preview: { host: "127.0.0.1", port: 4196, strictPort: true },
});
const url = "http://127.0.0.1:4196";
const issues = [];
let browser;
try {
  // Permit software WebGL fallback for the trusted local bundle on headless CI.
  const options = {
    ...(process.env.CHROME ? { channel: "chrome" } : {}),
    args: ["--enable-unsafe-swiftshader"],
  };
  try {
    browser = await chromium.launch(options);
  } catch (error) {
    if (!String(error).includes("Executable doesn't exist")) throw error;
    browser = await chromium
      .launch({ ...options, channel: "chrome" })
      .catch(() => chromium.launch({ ...options, channel: "msedge" }));
  }
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(8000);
  page.on("console", (m) => {
    if (["error", "warning"].includes(m.type())) issues.push(m.text());
  });
  page.on("pageerror", (e) => issues.push(e.message));
  await page.addInitScript(() => {
    const stats = (window.stats = {
      warmup: 0,
      frames: [],
      contexts: [],
      resources: 0,
      sounds: 0,
    });
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (type !== "webgl2") return getContext.call(this, type, ...args);
      if (sessionStorage.noGL) return null;
      const gl = getContext.call(this, type, ...args);
      if (!gl || stats.contexts.includes(gl)) return gl;
      stats.contexts.push(gl);
      for (const name of ["Buffer", "Program", "VertexArray", "Shader"]) {
        for (const [action, delta] of [
          ["create", 1],
          ["delete", -1],
        ]) {
          const method = action + name;
          const run = gl[method].bind(gl);
          gl[method] = (...params) => {
            stats.resources += delta;
            return run(...params);
          };
        }
      }
      const clear = gl.clear.bind(gl);
      gl.clear = (mask) => {
        if (this.parentElement?.dataset.ready)
          stats.frames.push(performance.now());
        else stats.warmup = performance.now();
        clear(mask);
      };
      return gl;
    };
    const oscillator = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () {
      stats.sounds++;
      return oscillator.call(this);
    };
  });
  const click = (name) =>
    page
      .getByRole("button", { name, exact: typeof name === "string" })
      .first()
      .click();
  const ready = () => page.locator(".diorama[data-ready] canvas").waitFor();
  const frames = () => page.evaluate(() => window.stats.frames.length);
  async function paused() {
    await page.waitForTimeout(180);
    const count = await frames();
    await page.waitForTimeout(220);
    assert.equal(await frames(), count, "hidden scene rendered");
  }
  async function active() {
    await page.waitForFunction(
      (n) => window.stats.frames.length > n + 2,
      await frames(),
    );
  }
  async function disposed() {
    await page.waitForFunction(
      () =>
        !window.stats.resources &&
        window.stats.contexts.every((gl) => gl.isContextLost()),
    );
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(url);
  await page.locator(".hearth .braise").waitFor();
  assert.equal(await page.evaluate(() => window.stats.contexts.length), 0);
  assert.equal(
    await page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .some((r) => r.name.includes("/Diorama-")),
    ),
    false,
  );
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.context().setOffline(true);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await ready();
  await page.context().setOffline(false);
  assert.equal(
    await page
      .locator(".diorama canvas")
      .evaluate((c) => c.width / c.clientWidth),
    2,
  );
  await click("Open settings and privacy");
  await paused();
  await click(/Quiet mode/);
  await click("Close settings and privacy");
  await active();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await paused();
  await page.evaluate(() => window.scrollTo(0, 0));
  await active();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await paused();
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await active();
  await click("Pantry");
  await disposed();
  await click("Demo Receipt");
  await click(/Confirm & Add/);
  await page.locator(".tile.rescue").first().waitFor();
  await click("Tonight");
  await ready();
  await page.locator('.hearth[aria-label*="Pantry rescue"]').waitFor();
  await click(/Dinner Duel/);
  await click("Start Duel");
  await disposed();
  const vote = page.locator(".vote");
  await vote.waitFor();
  await page.waitForTimeout(300);
  const r = await vote.boundingBox();
  await page.mouse.move(r.x + 120, r.y + 80);
  await page.mouse.down();
  await page.mouse.move(r.x + 215, r.y + 80, { steps: 4 });
  await page.waitForFunction(
    () =>
      getComputedStyle(document.querySelector(".decision.yes")).opacity === "1",
  );
  await page.mouse.up();
  await page
    .getByText(/2 \/ 5/)
    .first()
    .waitFor();
  for (let i = 1; i < 5; i++) await click("Yes");
  await click("Player 2 ready");
  await page.evaluate(() => {
    window.stats.frames = [];
  });
  await click("Yes");
  await ready();
  await page.waitForFunction(
    () => window.stats.frames.at(-1) - window.stats.frames[0] > 1200,
  );
  const times = await page.evaluate(() => window.stats.frames);
  console.log(
    "WebGL warmup (ms)",
    (times[0] - (await page.evaluate(() => window.stats.warmup))).toFixed(1),
  );
  const deltas = times
    .slice(1)
    .map((t, i) => t - times[i])
    .sort((a, b) => a - b);
  console.log(
    browser.version(),
    deltas.length,
    "Showtime frame intervals (ms), median / p95 / worst",
    deltas[Math.floor(deltas.length / 2)].toFixed(1),
    deltas[Math.ceil(0.95 * deltas.length) - 1].toFixed(1),
    deltas.at(-1).toFixed(1),
  );
  await click("Let’s Cook This");
  await disposed();
  while (
    await page.getByRole("button", { name: "Next Step", exact: true }).count()
  )
    await click("Next Step");
  await click("Mark Cooked!");
  await ready();
  await page.locator(".awarded .earned").first().waitFor();
  assert.ok((await page.evaluate(() => window.stats.sounds)) >= 20);
  await click("View Passport");
  await ready();
  const stamp = page.locator(".earned").first();
  await stamp.hover({ position: { x: 20, y: 20 } });
  await page.waitForFunction(() =>
    document
      .querySelector(".earned")
      .style.getPropertyValue("--ry")
      .startsWith("-"),
  );
  await click("Sprout cap");
  await page.evaluate(() => window.scrollTo(0, 0));
  await active();
  await page.evaluate(() =>
    window.stats.contexts
      .at(-1)
      .getExtension("WEBGL_lose_context")
      .loseContext(),
  );
  await page.locator(".hearth .braise").waitFor();
  await disposed();
  assert.equal(await stamp.getAttribute("data-flat"), "true");
  await page.evaluate(() => {
    sessionStorage.noGL = "1";
  });
  await page.reload();
  await page.locator(".hearth .braise").waitFor();
  await page.waitForFunction(() =>
    performance
      .getEntriesByType("resource")
      .some((r) => r.name.includes("/Diorama-")),
  );
  await click("Passport");
  await page.locator('.earned[data-flat="true"]').first().waitFor();
  assert.equal(await page.locator(".diorama").count(), 0);
  assert.deepEqual(issues, []);
  console.log(
    "Offline lazy load, DPR, pause/resume, cleanup, celebrations, foil, chime, context loss and fallbacks passed. No console warnings or errors.",
  );
} finally {
  if (issues.length) console.error(issues);
  await browser?.close();
  server.httpServer.close();
}
