import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");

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

const UNSAFE_ALLERGEN_PATTERNS = [
  /\bpeanut/i,
  /\bparmesan\b/i,
  /\bcheddar\b/i,
  /\bmozzarella\b/i,
  /\bmilk\b(?!.*coconut)/i,
  /\bdairy\b/i,
  /garlic basil pasta/i,
];

function assertNoUnsafeAllergens(surfaceName, text) {
  // Strip coconut milk so plant-based coconut milk doesn't false-positive on "milk"
  const sanitized = text.replace(/coconut\s+milk/gi, "coconut_base");
  for (const pattern of UNSAFE_ALLERGEN_PATTERNS) {
    assert.equal(
      pattern.test(sanitized),
      false,
      `CRITICAL ALLERGEN LEAK on ${surfaceName}: matched ${pattern} in "${text.slice(0, 160)}"`,
    );
  }
}

async function launchChromium() {
  try {
    return await chromium.launch({ headless: true });
  } catch (err) {
    if (String(err).includes("Executable doesn't exist")) {
      for (const channel of ["chrome", "msedge"]) {
        try {
          return await chromium.launch({ headless: true, channel });
        } catch {
          // Try next installed system browser channel.
        }
      }
    }
    throw err;
  }
}

try {
  await waitForServer(BASE_URL);

  const browser = await launchChromium();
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
    // STEP 1: Fresh launch — zero console errors, zero overflow at 360/390/430,
    // valid manifest.webmanifest, and offline Service Worker reload
    // ------------------------------------------------------------------
    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    await page
      .getByRole("heading", { name: "Tonight in Hearthline" })
      .waitFor();

    for (const width of [360, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      await assertNoHorizontalOverflow(`Tonight (${width}px)`);
    }
    await page.setViewportSize({ width: 390, height: 844 });

    // Verify manifest.webmanifest is valid and wired to SVG brand icon + palette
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
    assert.ok(
      manifestCheck.json.icons.some(
        (icon) => icon.src === "/icon.svg" && icon.type === "image/svg+xml",
      ),
      "Manifest must wire Hearthline's SVG brand icon",
    );

    // Wait for Service Worker to activate AND claim this client, then verify zero-network offline reload
    const swReady = await page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) return false;
      const reg = await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise((resolve) => {
          navigator.serviceWorker.addEventListener(
            "controllerchange",
            resolve,
            { once: true },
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
    await page
      .getByRole("heading", { name: "Tonight in Hearthline" })
      .waitFor();
    await page.getByRole("button", { name: "Pantry", exact: true }).click();
    await page.getByRole("heading", { name: "My Pantry" }).waitFor();
    await context.setOffline(false);
    console.log(
      "✔ Step 1 passed: Fresh launch, zero overflow across 360/390/430px, valid manifest, offline SW reload",
    );

    // ------------------------------------------------------------------
    // STEP 2: Pantry / Living Counter — mock fridge OCR scan -> review & save chips
    // -> verify Braise reacts and expiring items show saffron glow
    // ------------------------------------------------------------------
    const initialCountText = await page
      .locator(".page-heading > span")
      .innerText();
    const initialCount = Number.parseInt(initialCountText, 10);
    assert.ok(
      initialCount > 0,
      `Expected seeded pantry items, got ${initialCountText}`,
    );

    // Verify Braise starts calm before expiring items are scanned
    const braiseBefore = await page
      .locator(".counter-title svg.braise")
      .getAttribute("aria-label");
    assert.equal(
      braiseBefore,
      "Braise, calm",
      `Expected Braise to start calm, got "${braiseBefore}"`,
    );

    // Minimal valid 1x1 PNG buffer uploaded through the real file input (fridge OCR scan)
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
    const scanChipCount = await reviewDrawer.locator(".scan-chips > span").count();
    assert.ok(
      scanChipCount >= 3,
      `Expected detected scan review chips, got ${scanChipCount}`,
    );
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

    // Verify Braise reacts ("Braise, excited") and expiring items show saffron rescue glow (.tile.rescue)
    const braiseAfter = await page
      .locator(".counter-title svg.braise")
      .getAttribute("aria-label");
    assert.equal(
      braiseAfter,
      "Braise, excited",
      `Expected Braise to react with excited mood for expiring rescue items, got "${braiseAfter}"`,
    );
    const rescueTilesCount = await page.locator(".tile.rescue").count();
    assert.ok(
      rescueTilesCount > 0,
      "Expected expiring scanned items to show saffron rescue glow (.tile.rescue)",
    );
    console.log(
      `✔ Step 2 passed: Fridge OCR scan -> ${scanChipCount} chips saved (${initialCount} -> ${updatedCount}), Braise reacted (${braiseAfter}), ${rescueTilesCount} rescue tile(s) glowing`,
    );

    // ------------------------------------------------------------------
    // STEP 3: Allergen safety wall (CRITICAL) — set peanuts & dairy and verify
    // unsafe recipes NEVER appear in Tonight's 3 Picks, Dinner Duel,
    // Mystery Basket, OR Cook's Nook "Try with my pantry"
    // ------------------------------------------------------------------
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

    // 3A: Tonight's 3 Picks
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
      assertNoUnsafeAllergens(`Tonight's Pick (${card.title})`, card.fullText);
    }

    // 3B: Cook's Nook "Try with my pantry"
    await page.getByRole("button", { name: "Passport", exact: true }).click();
    await page.getByRole("heading", { name: "Flavor Passport" }).waitFor();
    const nookCards = page.locator("article.nook");
    const nookCount = await nookCards.count();
    assert.ok(nookCount > 0, "Expected at least 1 Cook's Nook postcard");
    for (let i = 0; i < nookCount; i++) {
      const text = await nookCards.nth(i).innerText();
      assertNoUnsafeAllergens(`Cook's Nook card #${i + 1}`, text);
    }
    await nookCards
      .first()
      .getByRole("button", { name: "Try with my pantry" })
      .click();
    await page
      .locator('section[aria-label="Allergen and dietary verification disclaimer"]')
      .waitFor();
    const nookRecipeText = await page.locator("main").innerText();
    assertNoUnsafeAllergens("Cook's Nook opened recipe", nookRecipeText);
    await page.getByRole("button", { name: "Back" }).click();

    // 3C: Mystery Basket items safety check
    await page.getByRole("button", { name: "Tonight", exact: true }).click();
    await page.getByRole("button", { name: /Mystery Basket/ }).click();
    await page.getByRole("heading", { name: "Mystery Basket" }).waitFor();
    const basketTilesText = await page.locator(".stage .tiles").innerText();
    assertNoUnsafeAllergens("Mystery Basket", basketTilesText);
    await page.getByRole("button", { name: "Tonight", exact: true }).click();

    // 3D: Dinner Duel cards safety check + STEP 4 (P1 & P2 swipes -> Showtime Reveal -> Let's Cook This)
    await page.getByRole("button", { name: /Dinner Duel/ }).click();
    await page.getByRole("button", { name: "Start Duel" }).click();
    await page.getByRole("heading", { name: "Would you cook this?" }).waitFor();
    await assertNoHorizontalOverflow("Dinner Duel");

    // Inspect all 5 P1 cards for allergens while swiping/voting Yes
    const duelCardTitles = [];
    for (let i = 0; i < 5; i++) {
      const voteCard = page.locator("article.pick.vote");
      await voteCard.waitFor();
      const cardTitle = (await voteCard.locator("h3").innerText()).trim();
      const cardText = await voteCard.innerText();
      assertNoUnsafeAllergens(`Dinner Duel P1 card #${i + 1} (${cardTitle})`, cardText);
      duelCardTitles.push(cardTitle);

      if (i === 0) {
        // Real swipe-right gesture on card 1
        const box = await voteCard.boundingBox();
        assert.ok(box, "Dinner Duel card must have a bounding box");
        await page.mouse.move(box.x + 80, box.y + 60);
        await page.mouse.down();
        await page.mouse.move(box.x + 195, box.y + 60, { steps: 5 });
        await page.mouse.up();
      } else {
        await page.getByRole("button", { name: "Yes" }).click();
      }
    }

    console.log(
      "✔ Step 3 passed: Allergen safety wall verified across Tonight's 3 Picks, Cook's Nook, Mystery Basket, and all 5 Dinner Duel cards",
    );

    // ------------------------------------------------------------------
    // STEP 4: Dinner Duel P2 handoff -> mutual Yes -> Showtime Reveal -> Let's Cook This
    // ------------------------------------------------------------------
    await page.getByRole("heading", { name: "Pass the phone" }).waitFor();
    await page.getByRole("button", { name: "Player 2 ready" }).click();

    const p2Card = page.locator("article.pick.vote");
    await p2Card.waitFor();
    const matchedTitle = (await p2Card.locator("h3").innerText()).trim();
    assert.equal(
      matchedTitle,
      duelCardTitles[0],
      "P2 first card should match P1 first card",
    );
    await page.getByRole("button", { name: "Yes" }).click();

    // Verify Showtime Reveal fires
    const reveal = page.locator("section.showtime");
    await reveal.waitFor();
    await reveal.getByRole("heading", { name: "It’s a match!" }).waitFor();
    await reveal.getByRole("heading", { name: matchedTitle }).waitFor();

    await reveal.getByRole("button", { name: "Let’s Cook This" }).click();
    await page.getByRole("heading", { name: matchedTitle }).waitFor();
    console.log(
      `✔ Step 4 passed: Dinner Duel mutual Yes -> Showtime Reveal fired -> opened "${matchedTitle}" Recipe View`,
    );

    // ------------------------------------------------------------------
    // STEP 5: Recipe & Focus Cook Mode — disclaimer visible, Focus Cook Mode,
    // toggle timer, add missing items to Shop, Mark Cooked!, confirm Passport stamp
    // ------------------------------------------------------------------
    const disclaimer = page.locator(
      'section[aria-label="Allergen and dietary verification disclaimer"]',
    );
    await disclaimer.waitFor();
    await assertNoHorizontalOverflow("Recipe & Cook View");

    const disclaimerBox = await disclaimer.boundingBox();
    assert.ok(disclaimerBox, "Allergen disclaimer bounding box must exist");
    assert.ok(
      disclaimerBox.y >= 0 && disclaimerBox.y + disclaimerBox.height <= 844,
      `Allergen disclaimer must be visible above fold (y=${Math.round(disclaimerBox.y)}..${Math.round(disclaimerBox.y + disclaimerBox.height)})`,
    );

    // Add missing items to Shop (if this matched recipe has missing items; otherwise scale or add from Tonight)
    const addMissingBtn = page.getByRole("button", {
      name: /Add \d+ Missing to List/,
    });
    let addedMissingFromCookView = false;
    if ((await addMissingBtn.count()) > 0) {
      await addMissingBtn.click();
      await page
        .getByRole("button", { name: "Added to Shopping List" })
        .waitFor();
      addedMissingFromCookView = true;
    }

    // Enter Focus Cook Mode, toggle timer, step to end, tap Mark Cooked!
    await page.getByRole("button", { name: /Start Focus Cook Mode/ }).click();
    const focusDialog = page.locator('dialog[aria-label="Focus Cook Mode"]');
    await focusDialog.waitFor({ state: "visible" });
    await focusDialog.getByText(/Step 1 of/).waitFor();

    // Toggle timer: Start -> Pause -> Reset
    const timerStartBtn = focusDialog.getByRole("button", { name: /Start/ });
    await timerStartBtn.click();
    const timerPauseBtn = focusDialog.getByRole("button", { name: /Pause/ });
    await timerPauseBtn.waitFor();
    await timerPauseBtn.click();
    await focusDialog.getByRole("button", { name: /Start/ }).waitFor();

    // Advance through all steps to Mark Cooked!
    while (
      (await focusDialog.getByRole("button", { name: /Next step/ }).count()) > 0
    ) {
      await focusDialog.getByRole("button", { name: /Next step/ }).click();
    }
    await focusDialog.getByRole("button", { name: /Mark Cooked!/ }).click();

    // Verify reward screen and Flavor Passport stamp unlock
    const cookReward = page.locator("section.showtime");
    await cookReward.waitFor();
    await cookReward.getByRole("heading", { name: "Dinner served!" }).waitFor();
    await cookReward.getByRole("button", { name: "View Passport" }).click();

    await page.getByRole("heading", { name: "Flavor Passport" }).waitFor();
    await page.getByText("Duel Champion", { exact: false }).first().waitFor();
    const earnedCount = await page.locator(".stamps .earned").count();
    assert.ok(
      earnedCount >= 1,
      `Expected at least 1 Flavor Passport stamp unlocked, got ${earnedCount}`,
    );

    // Equip an unlocked cosmetic & switch theme so Step 7 proves theme/cosmetic wipe too
    await page.getByRole("button", { name: "Sprout cap" }).click();
    assert.equal(
      await page
        .getByRole("button", { name: "Sprout cap" })
        .getAttribute("aria-pressed"),
      "true",
    );
    await page.getByRole("button", { name: "Rainy Dusk" }).click();
    assert.equal(await page.locator(".hearth").getAttribute("data-counter"), "1");
    console.log(
      `✔ Step 5 passed: Disclaimer visible above fold (y=${Math.round(disclaimerBox.y)}..${Math.round(disclaimerBox.y + disclaimerBox.height)}px), Focus Cook Mode timer toggled, Mark Cooked! unlocked ${earnedCount} Passport stamp(s)`,
    );

    // ------------------------------------------------------------------
    // STEP 6: Mystery Basket — complete quick mock round -> confirm dish postcard renders
    // ------------------------------------------------------------------
    await page.getByRole("button", { name: "Tonight", exact: true }).click();
    await page.getByRole("button", { name: /Mystery Basket/ }).click();
    await page.getByRole("heading", { name: "Mystery Basket" }).waitFor();
    await page.getByRole("button", { name: "Basket cleared!" }).click();

    const postcard = page.locator(
      'canvas.postcard[aria-label="Mystery Basket postcard"]',
    );
    await postcard.waitFor();
    const postcardBox = await postcard.boundingBox();
    assert.ok(
      postcardBox && postcardBox.width > 100 && postcardBox.height > 80,
      "Mystery Basket dish postcard PNG preview should render cleanly",
    );
    const postcardText = await postcard.textContent();
    assert.ok(
      postcardText && postcardText.includes("HEARTHLINE"),
      "Postcard should render Hearthline header and trio",
    );
    await page.getByRole("button", { name: "Back to Tonight" }).click();
    console.log(
      `✔ Step 6 passed: Mystery Basket cleared and dish postcard rendered (${Math.round(postcardBox.width)}x${Math.round(postcardBox.height)}px)`,
    );

    // ------------------------------------------------------------------
    // STEP 7: Shop & Privacy Wipe — check off an item, open Privacy/Settings,
    // Delete All My Data, reload, verify EVERYTHING is completely empty
    // ------------------------------------------------------------------
    if (!addedMissingFromCookView) {
      // Ensure at least one missing item is sent to Shop if the duel winner had 0 missing items
      const picksNow = await getVisiblePickCards();
      const idx = picksNow.findIndex((p) => /\+\s*\d+\s*missing/i.test(p.fullText));
      if (idx >= 0) {
        await page
          .locator("article.pick")
          .nth(idx)
          .getByRole("button", { name: "Cook This" })
          .click();
        await page
          .getByRole("button", { name: /Add \d+ Missing to List/ })
          .click();
        await page
          .getByRole("button", { name: "Added to Shopping List" })
          .waitFor();
        await page.getByRole("button", { name: "Open List" }).click();
      } else {
        await page.getByRole("button", { name: "Shop", exact: true }).click();
      }
    } else {
      await page.getByRole("button", { name: "Shop", exact: true }).click();
    }

    await page.getByRole("heading", { name: "Shopping List" }).waitFor();
    await assertNoHorizontalOverflow("Shopping List");

    const progressBar = page.getByRole("progressbar", {
      name: "Shopping complete",
    });
    const progressBefore = Number(
      await progressBar.getAttribute("aria-valuenow"),
    );
    await page
      .locator('button[aria-pressed="false"][aria-label^="Check off "]')
      .first()
      .click();
    await page.waitForFunction((prev) => {
      const el = document.querySelector('[role="progressbar"]');
      return el && Number(el.getAttribute("aria-valuenow")) > prev;
    }, progressBefore);

    // Open Settings/Privacy, flip theme to dark, then trigger Delete All My Data
    await page
      .getByRole("button", { name: "Open settings and privacy" })
      .click();
    const settingsDialog = page.locator(
      '[role="dialog"][aria-labelledby="settings-privacy-title"]',
    );
    await settingsDialog.waitFor();
    await settingsDialog
      .getByRole("button", { name: "dark", exact: true })
      .click();
    await settingsDialog
      .getByRole("button", { name: "Delete All My Data" })
      .click();
    await settingsDialog
      .getByRole("button", { name: "Yes, Delete Everything" })
      .click();
    await settingsDialog.waitFor({ state: "detached" });

    // Reload and verify EVERYTHING is completely empty
    await page.reload({ waitUntil: "networkidle" });

    // 1. Pantry empty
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

    // 2. Preferences empty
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

    // 3. Shopping list empty
    await page.getByRole("button", { name: "Shop", exact: true }).click();
    await page.getByText("Your shopping list is empty").waitFor();

    // 4. Passport stamps, theme unlocks, outfit & duel state completely reset
    await page.getByRole("button", { name: "Passport", exact: true }).click();
    await page.getByRole("heading", { name: "Flavor Passport" }).waitFor();
    await page.getByText("0 of 6 stamps · 0 dishes").waitFor();
    assert.equal(
      await page.locator(".stamps .earned").count(),
      0,
      "Expected 0 earned Passport stamps after wipe",
    );
    assert.equal(
      await page.getByRole("button", { name: /Sprout cap/ }).isDisabled(),
      true,
      "Expected Sprout cap unlock to be locked again after wipe",
    );
    assert.equal(await page.locator(".hearth").getAttribute("data-counter"), "0");
    for (const option of [/Rainy Dusk/, /Midnight Ramen/, /Chef & apron/, /Market headband/]) {
      assert.ok(await page.getByRole("button", {name: option}).isDisabled());
    }
    const postWipeThemeAndStorage = await page.evaluate(() => ({
      theme: document.documentElement.dataset.theme,
      hasHearthlineKey: Object.keys(localStorage).some((k) =>
        k.includes("hearthline"),
      ),
    }));
    assert.equal(
      postWipeThemeAndStorage.theme,
      "light",
      `Expected theme reset to light after wipe, got "${postWipeThemeAndStorage.theme}"`,
    );
    assert.equal(
      postWipeThemeAndStorage.hasHearthlineKey,
      false,
      "Expected wfd_mvp_v1:hearthline storage key to be removed after wipe",
    );

    // Confirm Tonight / Dinner Duel is clean (empty pantry -> duel unavailable / no residual duel state)
    await page.getByRole("button", { name: "Tonight", exact: true }).click();
    assert.equal(
      await page.locator("section.showtime").count(),
      0,
      "Expected no lingering Dinner Duel Showtime state after wipe",
    );

    console.log(
      "✔ Step 7 passed: Shop check-off + Delete All My Data persisted across reload (pantry, preferences, shopping list, Passport stamps, theme/cosmetic unlocks, and duel state all completely empty)",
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
      "\nALL 7 E2E HEARTHLINE PLAYBOX & SAFETY SMOKE TESTS PASSED AT 390x844 WITH ZERO CONSOLE/PAGE ERRORS.",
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
