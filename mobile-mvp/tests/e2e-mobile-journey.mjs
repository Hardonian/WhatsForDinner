import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");
import { chromium } from "playwright";
async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Retry until preview server is ready.
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

const PORT = 4187;
const BASE_URL = `http://127.0.0.1:${PORT}`;

const distIndex = path.join(projectRoot, "dist", "index.html");
if (!fs.existsSync(distIndex)) {
  throw new Error(
    "dist/index.html not found. Run `npm run build` before `npm run test:e2e`.",
  );
}

const previewProc = spawn(
  process.execPath,
  [
    path.join(projectRoot, "node_modules", "vite", "bin", "vite.js"),
    "preview",
    "--host",
    "127.0.0.1",
    "--port",
    String(PORT),
    "--strictPort",
  ],
  {
    cwd: projectRoot,
    stdio: ["ignore", "pipe", "pipe"],
  },
);

let previewStderr = "";
previewProc.stderr.on("data", (chunk) => {
  previewStderr += chunk.toString();
});

const consoleErrors = [];
const pageErrors = [];

try {
  await waitForServer(BASE_URL);

  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      reducedMotion: "reduce",
    });

    // Stub clipboard so copy export can be asserted deterministically in headless mode
    await context.addInitScript(() => {
      window.__wfdCopiedText = "";
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (text) => {
            window.__wfdCopiedText = String(text);
          },
        },
      });
    });

    const page = await context.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(String(err));
    });

    const assertNoHorizontalOverflow = async (screenName) => {
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      assert.ok(
        metrics.scrollWidth <= metrics.clientWidth,
        `${screenName}: horizontal overflow detected (scrollWidth=${metrics.scrollWidth} > clientWidth=${metrics.clientWidth})`,
      );
    };

    // ------------------------------------------------------------------
    // STEP 1: Fresh launch + PWA manifest + offline SW + mobile layout
    // ------------------------------------------------------------------
    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Pantry", exact: true }).click();
    await page.getByRole("heading", { name: "My Pantry" }).waitFor();
    await assertNoHorizontalOverflow("Pantry (fresh launch)");

    // Verify manifest.webmanifest is valid and reachable
    const manifestCheck = await page.evaluate(async () => {
      const res = await fetch("/manifest.webmanifest");
      const json = await res.json();
      return { status: res.status, json };
    });
    assert.equal(manifestCheck.status, 200);
    assert.equal(manifestCheck.json.display, "standalone");
    assert.equal(manifestCheck.json.orientation, "portrait");
    assert.equal(manifestCheck.json.background_color, "#FAF7F2");
    assert.equal(manifestCheck.json.theme_color, "#D94F30");
    assert.ok(manifestCheck.json.icons.length >= 3);

    // Wait for Service Worker to activate AND claim this client, then verify zero-network offline reload
    const swReady = await page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) return false;
      const reg = await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise((resolve) => {
          navigator.serviceWorker.addEventListener(
            "controllerchange",
            resolve,
            {
              once: true,
            },
          );
        });
      }
      return Boolean(reg.active && navigator.serviceWorker.controller);
    });
    assert.equal(
      swReady,
      true,
      "Service Worker should activate and claim client for offline caching",
    );

    await context.setOffline(true);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Pantry", exact: true }).click();
    await page.getByRole("heading", { name: "My Pantry" }).waitFor();
    await context.setOffline(false);
    console.log(
      "✔ Step 1 passed: Fresh launch, zero overflow, valid manifest, offline SW reload",
    );

    // ------------------------------------------------------------------
    // STEP 2: Snap/Upload mock fridge photo -> review & save into Pantry
    // ------------------------------------------------------------------
    const initialCountText = await page
      .locator(".page-heading > span")
      .innerText();
    const initialCount = Number.parseInt(initialCountText, 10);
    assert.ok(
      initialCount > 0,
      `Expected seeded pantry items, got ${initialCountText}`,
    );

    // Minimal valid 1x1 PNG buffer uploaded through the real file input
    const pngBase64 =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    await page
      .locator(
        'input[type="file"][aria-label="Choose fridge or receipt photo"]',
      )
      .setInputFiles({
        name: "fridge-mock.png",
        mimeType: "image/png",
        buffer: Buffer.from(pngBase64, "base64"),
      });

    const reviewDrawer = page.locator(
      'section[aria-label="Review detected ingredients"]',
    );
    await reviewDrawer.waitFor();
    await assertNoHorizontalOverflow("Pantry (scan review drawer)");

    await reviewDrawer.getByRole("button", { name: /Confirm & Add/ }).click();
    await reviewDrawer.waitFor({ state: "detached" });

    const updatedCountText = await page
      .locator(".page-heading > span")
      .innerText();
    const updatedCount = Number.parseInt(updatedCountText, 10);
    assert.ok(
      updatedCount > initialCount,
      `Expected pantry count to increase after scan save (${initialCount} -> ${updatedCount})`,
    );
    console.log(
      `✔ Step 2 passed: Fridge photo upload -> reviewed & saved (${initialCount} -> ${updatedCount} items)`,
    );

    // ------------------------------------------------------------------
    // STEP 3: Set allergen flags (peanuts & dairy) -> verify strict exclusion
    // ------------------------------------------------------------------
    // Also add peanut butter & parmesan so unsafe recipes would score high if not blocked
    const quickInput = page.locator(
      'input[aria-label="Add pantry ingredient"]',
    );
    for (const risky of ["peanut butter", "noodles", "pasta", "parmesan"]) {
      await quickInput.fill(risky);
      await page
        .getByRole("button", { name: "Add ingredient to pantry" })
        .click();
    }

    await page.getByRole("button", { name: /Tastes & Allergens/ }).click();
    await page.getByRole("button", { name: /^peanuts$/i }).click();
    await page.getByRole("button", { name: /^dairy$/i }).click();

    // Navigate to Tonight's 3 Picks
    await page.getByRole("button", { name: "Tonight", exact: true }).click();
    await page
      .getByRole("heading", { name: "Tonight in Hearthline" })
      .waitFor();
    await assertNoHorizontalOverflow("Tonight's 3 Picks");

    const getVisiblePickCards = async () => {
      return page.locator("article.pick").evaluateAll((articles) =>
        articles.map((el) => ({
          title: el.querySelector("h3")?.textContent?.trim() ?? "",
          timeText: el.querySelector(".time")?.textContent?.trim() ?? "",
          fullText: el.textContent ?? "",
        })),
      );
    };

    const picksAfterAllergens = await getVisiblePickCards();
    assert.equal(
      picksAfterAllergens.length,
      3,
      "Should display exactly 3 dinner picks",
    );
    for (const card of picksAfterAllergens) {
      const lower = card.fullText.toLowerCase();
      assert.equal(
        lower.includes("peanut"),
        false,
        `Unsafe peanut recipe leaked: ${card.title}`,
      );
      assert.equal(
        lower.includes("parmesan"),
        false,
        `Unsafe dairy recipe leaked: ${card.title}`,
      );
      assert.equal(
        lower.includes("garlic basil pasta"),
        false,
        `Unsafe dairy pasta leaked: ${card.title}`,
      );
      assert.equal(
        lower.includes("contains: dairy"),
        false,
        `Unsafe dairy flag leaked: ${card.title}`,
      );
      assert.equal(
        lower.includes("contains: peanuts"),
        false,
        `Unsafe peanut flag leaked: ${card.title}`,
      );
    }
    console.log(
      "✔ Step 3 passed: Peanuts & dairy allergens set; 0 unsafe recipes in Tonight's 3 Picks",
    );

    // ------------------------------------------------------------------
    // STEP 4: Swap / Not Tonight + Cook-time filter (≤ 15 min)
    // ------------------------------------------------------------------
    const firstTitleBeforeSwap = picksAfterAllergens[0].title;
    await page
      .getByRole("button", { name: `Swap ${firstTitleBeforeSwap}` })
      .click();

    await page.waitForFunction((oldTitle) => {
      const titles = Array.from(
        document.querySelectorAll("article.pick h3"),
      ).map((h) => h.textContent?.trim());
      return titles.length === 3 && !titles.includes(oldTitle);
    }, firstTitleBeforeSwap);

    const picksAfterSwap = await getVisiblePickCards();
    assert.equal(
      picksAfterSwap.some((p) => p.title === firstTitleBeforeSwap),
      false,
      "Swapped recipe should not remain in Tonight's 3 Picks",
    );

    const nextFirstTitle = picksAfterSwap[0].title;
    await page
      .getByRole("button", { name: `Not tonight for ${nextFirstTitle}` })
      .click();
    await page.waitForFunction((oldTitle) => {
      const titles = Array.from(
        document.querySelectorAll("article.pick h3"),
      ).map((h) => h.textContent?.trim());
      return titles.length === 3 && !titles.includes(oldTitle);
    }, nextFirstTitle);

    // Filter to ≤ 15 min (reset swaps first if needed, or test directly)
    await page.getByRole("button", { name: "≤ 15 min" }).click();
    await page.waitForTimeout(150);
    const fastPicks = await getVisiblePickCards();
    assert.equal(
      fastPicks.length,
      3,
      "≤ 15 min filter should still show 3 eligible fast picks",
    );
    for (const card of fastPicks) {
      const match = card.timeText.match(/(\d+)\s*min/i);
      assert.ok(match, `Could not parse cook time from "${card.timeText}"`);
      const mins = Number.parseInt(match[1], 10);
      assert.ok(
        mins <= 15,
        `Pick "${card.title}" exceeded 15 min filter (${mins} min)`,
      );
    }
    console.log(
      "✔ Step 4 passed: Swap, Not Tonight, and ≤ 15 min filter verified",
    );

    // ------------------------------------------------------------------
    // STEP 5: Recipe & Cook View -> disclaimer visible above fold, Focus Cook Mode, Add missing to list
    // ------------------------------------------------------------------
    // Choose a pick that has missing items so we can verify "Add missing to list"
    const pickWithMissingIndex = fastPicks.findIndex((p) =>
      /\+\s*\d+\s*missing/i.test(p.fullText),
    );
    assert.ok(
      pickWithMissingIndex >= 0,
      "Expected at least one pick with missing ingredients",
    );
    await page
      .locator("article.pick")
      .nth(pickWithMissingIndex)
      .getByRole("button", { name: "Cook This" })
      .click();

    const disclaimer = page.locator(
      'section[aria-label="Allergen and dietary verification disclaimer"]',
    );
    await disclaimer.waitFor();
    await assertNoHorizontalOverflow("Recipe & Cook View");

    // Verify allergen disclaimer is visible in the 390x844 viewport WITHOUT scrolling
    const disclaimerBox = await disclaimer.boundingBox();
    const scrollY = await page.evaluate(() => window.scrollY);
    assert.equal(scrollY, 0, "Cook View should open at top of screen");
    assert.ok(disclaimerBox, "Allergen disclaimer bounding box must exist");
    assert.ok(
      disclaimerBox.y >= 0 && disclaimerBox.y + disclaimerBox.height <= 844,
      `Allergen disclaimer must be visible without scrolling off-screen (top=${Math.round(disclaimerBox.y)}, bottom=${Math.round(disclaimerBox.y + disclaimerBox.height)}, viewportHeight=844)`,
    );

    // Enter Focus Cook Mode
    await page.getByRole("button", { name: /Start Focus Cook Mode/ }).click();
    const focusDialog = page.locator('dialog[aria-label="Focus Cook Mode"]');
    await focusDialog.waitFor({ state: "visible" });
    await focusDialog.getByText(/Step 1 of/).waitFor();
    await focusDialog.getByRole("button", { name: /Next step/ }).click();
    await focusDialog.getByText(/Step 2 of/).waitFor();
    await focusDialog.getByRole("button", { name: "Exit" }).click();
    await focusDialog.waitFor({ state: "hidden" });

    // Test "Add missing to list"
    const addMissingBtn = page.getByRole("button", {
      name: /Add \d+ Missing to List/,
    });
    await addMissingBtn.click();
    await page
      .getByRole("button", { name: "Added to Shopping List" })
      .waitFor();
    console.log(
      `✔ Step 5 passed: Cook View disclaimer visible above fold (y=${Math.round(disclaimerBox.y)}..${Math.round(disclaimerBox.y + disclaimerBox.height)}px), Focus Cook Mode & Add Missing verified`,
    );

    // ------------------------------------------------------------------
    // STEP 6: Shopping List -> check off item, progress bar updates, copy export
    // ------------------------------------------------------------------
    await page.getByRole("button", { name: "Open List" }).click();
    await page.getByRole("heading", { name: "Shopping List" }).waitFor();
    await assertNoHorizontalOverflow("Shopping List");

    const progressBar = page.getByRole("progressbar", {
      name: "Shopping complete",
    });
    const progressBefore = Number(
      await progressBar.getAttribute("aria-valuenow"),
    );

    const firstUncheckedBtn = page
      .locator('button[aria-pressed="false"][aria-label^="Check off "]')
      .first();
    await firstUncheckedBtn.click();

    await page.waitForFunction((prev) => {
      const el = document.querySelector('[role="progressbar"]');
      return el && Number(el.getAttribute("aria-valuenow")) > prev;
    }, progressBefore);
    const progressAfter = Number(
      await progressBar.getAttribute("aria-valuenow"),
    );
    assert.ok(
      progressAfter > progressBefore,
      `Expected progress bar to increase (${progressBefore}% -> ${progressAfter}%)`,
    );

    await page.getByRole("button", { name: "Copy" }).click();
    await page.getByText(/Copied plain-text list/).waitFor();
    const copiedText = await page.evaluate(() => window.__wfdCopiedText);
    assert.ok(
      copiedText.includes("[x]") || copiedText.includes("[ ]"),
      "Exported list should contain checklist lines",
    );
    assert.equal(
      copiedText.toLowerCase().includes("peanuts"),
      false,
      "Exported list must never leak allergen profile",
    );
    console.log(
      `✔ Step 6 passed: Shopping List item checked (${progressBefore}% -> ${progressAfter}%) & plain-text copy verified`,
    );

    // ------------------------------------------------------------------
    // STEP 7: Settings/Privacy -> Delete All My Data -> Reload -> Confirm empty
    // ------------------------------------------------------------------
    await page
      .getByRole("button", { name: "Open settings and privacy" })
      .click();
    const settingsDialog = page.locator(
      '[role="dialog"][aria-labelledby="settings-privacy-title"]',
    );
    await settingsDialog.waitFor();
    await settingsDialog
      .getByRole("button", { name: "Delete All My Data" })
      .click();
    await settingsDialog
      .getByRole("button", { name: "Yes, Delete Everything" })
      .click();
    await settingsDialog.waitFor({ state: "detached" });

    // Reload the app and verify complete wipe persists across reloads
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Pantry", exact: true }).click();
    await page.getByRole("heading", { name: "My Pantry" }).waitFor();

    const postDeletePantryCount = await page
      .locator(".page-heading > span")
      .innerText();
    assert.equal(
      postDeletePantryCount.trim(),
      "0 items",
      `Expected 0 pantry items after reload, got "${postDeletePantryCount}"`,
    );

    const tastesSummary = await page
      .locator('section[aria-label="Tastes and allergens setup"]')
      .innerText();
    assert.ok(
      tastesSummary.includes("0 cuisines"),
      `Expected 0 cuisines after reload, got: ${tastesSummary}`,
    );
    assert.ok(
      tastesSummary.includes("0 allergens excluded"),
      `Expected 0 allergens after reload, got: ${tastesSummary}`,
    );

    await page.getByRole("button", { name: "Shop", exact: true }).click();
    await page.getByText("Your shopping list is empty").waitFor();
    console.log(
      "✔ Step 7 passed: Delete All My Data persisted across reload (pantry, preferences, shopping list all empty)",
    );

    assert.deepEqual(
      consoleErrors,
      [],
      `Console errors occurred: ${consoleErrors.join("; ")}`,
    );
    assert.deepEqual(
      pageErrors,
      [],
      `Page errors occurred: ${pageErrors.join("; ")}`,
    );
    console.log(
      "\nALL 7 E2E MOBILE JOURNEY STEPS PASSED AT 390x844 WITH ZERO CONSOLE/PAGE ERRORS.",
    );
  } finally {
    await browser.close();
  }
} finally {
  previewProc.kill();
  if (previewStderr.trim()) {
    console.error("[vite preview stderr]", previewStderr.trim());
  }
}
