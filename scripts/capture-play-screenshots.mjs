#!/usr/bin/env node
/**
 * Captures the 6 Play Store portrait screenshots (1080x2340 PNGs, 360x780 @ 3x DPR)
 * matching the shotlist in DOCS/PLAY_STORE_READY.md against the built mobile-mvp/dist/.
 *
 * Output directory: mobile-mvp/play-store/screenshots/
 *   01-tonight-5pm-pick-light.png
 *   02-fridge-board-expanded.png
 *   03-squad-dinner-duel-setup.png
 *   04-dinner-duel-winner.png
 *   05-focus-cook-mode-dark.png
 *   06-shopping-list-and-privacy.png
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const mobileDir = path.join(repoRoot, "mobile-mvp");
const outDir = path.join(mobileDir, "play-store", "screenshots");

const require = createRequire(path.join(mobileDir, "package.json"));
const { chromium } = require("playwright");
const { preview } = await import(
  "file:///" + path.join(mobileDir, "node_modules", "vite", "dist", "node", "index.js").replace(/\\/g, "/")
);

fs.mkdirSync(outDir, { recursive: true });

function readPngDims(filePath) {
  const buf = fs.readFileSync(filePath);
  const sig = buf.subarray(0, 8).toString("hex");
  assert.equal(sig, "89504e470d0a1a0a", `Invalid PNG signature: ${filePath}`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    bytes: buf.length,
  };
}

const server = await preview({
  root: mobileDir,
  preview: { host: "127.0.0.1", port: 4198, strictPort: true },
});
const url = "http://127.0.0.1:4198";
let browser;

try {
  browser = await chromium
    .launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] })
    .catch(() => chromium.launch({ args: ["--enable-unsafe-swiftshader"] }));

  const context = await browser.newContext({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 360, height: 780 },
    deviceScaleFactor: 3,
  });
  const page = await context.newPage();

  const consoleIssues = [];
  page.on("pageerror", (err) => consoleIssues.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") {
      consoleIssues.push(`console.${msg.type()}: ${msg.text()}`);
    }
  });
  page.setDefaultTimeout(8000);

  const capture = async (fileName) => {
    await page.waitForTimeout(300);
    const fullPath = path.join(outDir, fileName);
    await page.screenshot({ path: fullPath, type: "png" });
    const dims = readPngDims(fullPath);
    assert.equal(dims.width, 1080, `${fileName} width must be 1080`);
    assert.equal(dims.height, 2340, `${fileName} height must be 2340`);
    console.log(
      `[OK] mobile-mvp/play-store/screenshots/${fileName.padEnd(34)} ${dims.width}x${dims.height} (${(dims.bytes / 1024).toFixed(1)} kB)`,
    );
  };

  // Seed clean light-mode session and add realistic expiring Fridge Board items via UI
  await page.goto(url);
  await page.locator(".pick .actions button").first().waitFor();
  await page.evaluate(() => {
    const key = "wfd_mvp_v1:hearthline";
    const cur = JSON.parse(localStorage.getItem(key) || "null") || {};
    localStorage.setItem(key, JSON.stringify({ ...cur, theme: "light" }));
  });
  await page.reload();
  await page.locator(".pick .actions button").first().waitFor();

  const ensureFridgeOpen = async () => {
    const isOpen = await page.locator("details.fridge").evaluate((el) => el.open);
    if (!isOpen) {
      await page.locator(".fridge summary").click();
      await page.getByLabel("Add expiring fridge item").waitFor();
    }
  };

  for (const [bucketLabel, itemName] of [
    ["Today", "apple"],
    ["2 days", "spinach"],
    ["Week", "eggs"],
  ]) {
    await ensureFridgeOpen();
    await page.getByRole("group", { name: "Expiry window" }).getByRole("button", { name: bucketLabel, exact: true }).click();
    await page.getByLabel("Add expiring fridge item").fill(itemName);
    await page.getByRole("button", { name: "Add expiring item" }).click();
    await page.waitForTimeout(200);
  }

  // Shot 2 first while Fridge Board is expanded (wait for toast to clear for clean UI)
  await ensureFridgeOpen();
  await page.waitForTimeout(4300);
  await capture("02-fridge-board-expanded.png");

  // Collapse Fridge Board and scroll to top for Shot 1 (Tonight's #1 5 PM Pick Light Mode)
  await page.locator(".fridge summary").click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator(".pick").first().locator(".fridge-nudge-pill").waitFor();

  // Verify no horizontal overflow and 1-tap CTA above dock before Shot 1
  const shot1Layout = await page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth > window.innerWidth;
    const cta = document.querySelector(".pick .actions button").getBoundingClientRect();
    const dock = document.querySelector(".dock").getBoundingClientRect();
    return { overflow, aboveDock: cta.bottom <= dock.top };
  });
  assert.equal(shot1Layout.overflow, false, "Shot 1 horizontal overflow");
  assert.equal(shot1Layout.aboveDock, true, "Shot 1 Cook This CTA must sit above dock");

  // Shot 1: Tonight's 5 PM Pick (Light Mode)
  await capture("01-tonight-5pm-pick-light.png");

  // Shot 3: Squad Dinner Duel Setup & Union Allergen Pill
  await page.getByRole("button", { name: /Dinner Duel/i }).click();
  await page.getByRole("button", { name: "3", exact: true }).click();
  await page.getByRole("button", { name: "Little Explorer" }).click();
  await page.getByRole("button", { name: /^soy$/i }).click();
  await page.locator(".union-allergen-pill").waitFor();
  await capture("03-squad-dinner-duel-setup.png");

  // Shot 4: Dinner Duel Winner Reveal
  await page.getByRole("button", { name: "Start Duel", exact: true }).click();
  for (let player = 1; player <= 3; player++) {
    if (player > 1) {
      await page.getByRole("button", { name: `Player ${player} ready` }).click();
    }
    const countText = await page.locator(".stage > small").innerText();
    const total = Number(countText.split("/").at(-1)?.trim() || 5);
    for (let i = 0; i < (player === 3 ? 1 : total); i++) {
      await page.getByRole("button", { name: "Yes", exact: true }).click();
    }
  }
  await page.locator(".showtime").waitFor();
  await capture("04-dinner-duel-winner.png");
  await page.getByRole("button", { name: /Tonight/i }).click();
  await page.locator(".pick .actions button").first().waitFor();

  // Shot 5: Focus Cook Mode (Dark Mode)
  await page.evaluate(() => {
    const key = "wfd_mvp_v1:hearthline";
    const cur = JSON.parse(localStorage.getItem(key) || "null") || {};
    localStorage.setItem(key, JSON.stringify({ ...cur, theme: "dark" }));
  });
  await page.reload();
  await page.locator(".pick .actions button").first().waitFor();
  await page.locator(".pick").first().getByRole("button", { name: /Cook This/i }).click();
  await page.getByRole("button", { name: /Focus Cook Mode/i }).click();
  await page.locator("dialog.focus-cook[open]").waitFor();
  await capture("05-focus-cook-mode-dark.png");

  // Close dialog & recipe sheet, switch back to light mode for Shot 6
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^Back$/i }).click();
  await page.evaluate(() => {
    const key = "wfd_mvp_v1:hearthline";
    const cur = JSON.parse(localStorage.getItem(key) || "null") || {};
    localStorage.setItem(key, JSON.stringify({ ...cur, theme: "light" }));
  });
  await page.reload();
  await page.locator(".pick .actions button").first().waitFor();

  // Shot 6: Aisle-Grouped Shopping List (with Privacy & Share controls)
  await page.getByRole("button", { name: /Shop/i }).click();
  await page.locator(".list-heading").waitFor();
  // Add a quick item if list is empty so screenshot looks rich and realistic
  const addInput = page.getByPlaceholder(/Add grocery item/i);
  if (await addInput.isVisible().catch(() => false)) {
    await addInput.fill("fresh basil");
    await page.getByRole("button", { name: /^Add$/i }).click();
  }
  await capture("06-shopping-list-and-privacy.png");

  assert.deepEqual(
    consoleIssues,
    [],
    `Expected zero console errors/warnings, got:\n${consoleIssues.join("\n")}`,
  );
  console.log("All 6 Play Store screenshots (1080x2340) captured with 0 console errors/warnings.");
} finally {
  await browser?.close();
  server.httpServer.close();
}
