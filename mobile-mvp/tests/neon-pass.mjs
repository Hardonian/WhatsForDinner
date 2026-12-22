import assert from "node:assert/strict";
import { preview } from "vite";
import { chromium } from "playwright";

const server = await preview({
  preview: { host: "127.0.0.1", port: 4199, strictPort: true },
});
const url = "http://127.0.0.1:4199";
let browser;

try {
  browser = await chromium
    .launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] })
    .catch(() => chromium.launch({ args: ["--enable-unsafe-swiftshader"] }));

  const page = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });

  const consoleIssues = [];
  page.on("pageerror", (err) => consoleIssues.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") {
      consoleIssues.push(`console.${msg.type()}: ${msg.text()}`);
    }
  });
  page.setDefaultTimeout(7000);

  await page.goto(url);
  await page.locator(".pick .actions button").first().waitFor();

  // 1. Verify 6 viewport/color combos with zero overflow, 1-tap trigger above dock, and cross-contact disclaimer
  const key = "wfd_mvp_v1:hearthline";
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    for (const theme of ["light", "dark"]) {
      await page.evaluate(
        ({ key, theme }) => {
          const cur = JSON.parse(localStorage.getItem(key) || "null") || {};
          localStorage.setItem(key, JSON.stringify({ ...cur, theme }));
        },
        { key, theme },
      );
      await page.reload();
      await page.locator(".pick .actions button").first().waitFor();
      await page.waitForTimeout(250);

      const layout = await page.evaluate(() => {
        const overflow = document.documentElement.scrollWidth > window.innerWidth;
        const ctaRect = document
          .querySelector(".pick .actions button")
          .getBoundingClientRect();
        const dockRect = document.querySelector(".dock").getBoundingClientRect();
        const hasDisclaimer = document.body.innerText.includes(
          "cross-contact safety",
        );
        return {
          overflow,
          aboveDock: ctaRect.bottom <= dockRect.top,
          hasDisclaimer,
        };
      });
      assert.equal(
        layout.overflow,
        false,
        `Horizontal overflow at ${width}px ${theme}`,
      );
      assert.equal(
        layout.aboveDock,
        true,
        `1-tap Cook This button pushed below dock at ${width}px ${theme}`,
      );
      assert.equal(
        layout.hasDisclaimer,
        true,
        `Cross-contact disclaimer missing at ${width}px ${theme}`,
      );
    }
  }
  console.log("6 viewport/color combos (360/390/430 x light/dark) passed.");

  // Reset to 390 light for feature E2E checks
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate((k) => {
    const cur = JSON.parse(localStorage.getItem(k) || "null") || {};
    localStorage.setItem(k, JSON.stringify({ ...cur, theme: "light" }));
  }, key);
  await page.reload();
  await page.locator(".pick .actions button").first().waitFor();

  // 2. Feature Expansion A: 7-Day Fridge Board -> 5 PM Pick Nudge + Swap + Delete/Undo + Offline Persistence
  await page.locator(".fridge summary").click();
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await page.getByLabel("Add expiring fridge item").fill("apple");
  await page.getByRole("button", { name: "Add expiring item" }).click();

  // Verify "Uses your apple" pill surfaces on Tonight's #1 5 PM pick
  const nudgePill = page.locator(".pick").first().locator(".fridge-nudge-pill");
  await nudgePill.waitFor();
  assert.match(await nudgePill.innerText(), /Uses your apple/i);

  // Verify offline persistence after reload
  await page.reload();
  await page.locator(".pick").first().locator(".fridge-nudge-pill").waitFor();

  // Verify instant delete + Undo restores the item
  await page.locator(".fridge summary").click();
  await page.getByRole("button", { name: "Remove expiring apple" }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await page.locator(".pick").first().locator(".fridge-nudge-pill").waitFor();

  // Verify 1-tap swap works smoothly from the nudged pick
  await page.locator(".pick").first().getByRole("button", { name: /Swap/i }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  console.log("7-Day Fridge Board -> 5 PM pick nudge, undo & persistence passed.");

  // 3. Verify Cook View recipe sheet disclaimer
  await page.locator(".pick").first().getByRole("button", { name: /Cook This/i }).click();
  await page.getByText(/cross-contact/i).first().waitFor();
  await page.getByRole("button", { name: /^Back$/i }).click();

  // 4. Feature Expansion B: 2-4 Player Squad Dinner Duel + Union Allergen Pill + Winner Checklist
  await page.getByRole("button", { name: /Dinner Duel/i }).click();
  await page.getByRole("button", { name: "3", exact: true }).click();
  await page.getByRole("button", { name: "Little Explorer" }).click();
  await page.getByRole("button", { name: /^soy$/i }).click();

  const unionPill = page.locator(".union-allergen-pill");
  await unionPill.waitFor();
  assert.match(await unionPill.innerText(), /Hard-blocked for all 3 players:.*soy/i);

  await page.getByRole("button", { name: "Start Duel", exact: true }).click();
  for (let player = 1; player <= 3; player++) {
    if (player > 1) {
      await page.getByRole("button", { name: `Player ${player} ready` }).click();
    }
    const countText = await page.locator(".stage > small").innerText();
    const total = Number(countText.split("/").at(-1)?.trim() || 5);
    for (let i = 0; i < (player === 3 ? 1 : total); i++) {
      const cardText = await page.locator(".vote").innerText();
      assert.doesNotMatch(cardText, /\btofu\b|\bsoy\b/i);
      await page.getByRole("button", { name: "Yes", exact: true }).click();
    }
  }

  // Winner card assertions: prep time, Braise reaction, Missing Ingredients checklist, cross-contact disclaimer
  await page.locator(".showtime").waitFor();
  const winnerText = await page.locator(".showtime").innerText();
  assert.match(winnerText, /\d+\s*min/i, "Winner card must show prep time");
  assert.match(winnerText, /Braise approves/i, "Winner card must show Braise reaction");
  assert.match(
    winnerText,
    /Missing Ingredients|All ingredients on hand/i,
    "Winner card must show Missing Ingredients checklist",
  );
  assert.match(
    winnerText,
    /cross-contact/i,
    "Winner card must show cross-contact disclaimer",
  );
  await page.getByRole("button", { name: /Tonight/i }).click();
  console.log("Squad Dinner Duel union-allergen pill & winner checklist passed.");

  // 5. Reduced-motion fallback check
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await page.locator(".pick .actions button").first().waitFor();
  await page.locator(".flat-tap").waitFor();
  console.log("Reduced-motion fallback passed.");

  assert.deepEqual(
    consoleIssues,
    [],
    `Expected zero console errors/warnings, got:\n${consoleIssues.join("\n")}`,
  );
  console.log("Zero console errors/warnings confirmed.");
} finally {
  await browser?.close();
  server.httpServer.close();
}
