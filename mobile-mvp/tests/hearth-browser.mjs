import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({
  preview: { host: "127.0.0.1", port: 4194, strictPort: true },
});
const errors = new Set();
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
  const browser = await launchChromium();
  try {
    for (const width of [360, 390, 430]) {
      for (const theme of ["light", "dark"]) {
        const page = await browser.newPage({
          viewport: { width, height: 844 },
          reducedMotion: "reduce",
          isMobile: true,
          hasTouch: true,
        });
        page.setDefaultTimeout(4000);
        page.on("pageerror", (err) => errors.add(err.message));
        await page.goto("http://127.0.0.1:4194");
        await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
        const click = (name) =>
          page
            .getByRole("button", { name, exact: typeof name === "string" })
            .first()
            .click();
        await click("Open settings and privacy");
        await click(theme);
        async function audit(name) {
          const results = await page.evaluate(async () => {
            const issues = [];
            if (document.documentElement.scrollWidth > innerWidth)
              issues.push("page overflow");
            for (const el of document.querySelectorAll(
              "button,a,input:not([type=file]),select,dialog[open],.sheet,[role=dialog]>div",
            )) {
              const r = el.getBoundingClientRect();
              if (!r.width || !r.height) continue;
              if (
                r.width < 44 ||
                r.height < 44 ||
                r.left < -0.5 ||
                r.right > innerWidth + 0.5 ||
                el.scrollWidth > el.clientWidth + 1
              )
                issues.push(
                  el.outerHTML.slice(0, 85) +
                    " " +
                    r.width +
                    "x" +
                    r.height +
                    " " +
                    el.scrollWidth +
                    "/" +
                    el.clientWidth,
                );
            }
            const check = await window.axe.run({ runOnly: ["color-contrast"] });
            for (const rule of check.violations)
              for (const node of rule.nodes)
                issues.push(node.html.slice(0, 90) + node.failureSummary);
            return issues;
          });
          for (const r of results) errors.add(theme + " " + name + " " + r);
          if (process.env.CAPTURE && width === 390)
            await page.screenshot({ path: "dist/" + name + theme + ".png" });
        }
        await audit("settings");
        await click("Close settings and privacy");
        await audit("tonight");
        await click("Pin to Fridge Board");
        await click("Mon");
        await page.locator(".fridge summary").click();
        await audit("week");
        await click("Pantry");
        await audit("pantry");
        await click(/Tastes & Allergens/);
        await audit("tastes");
        await click(/^peanuts$/i);
        await click(/^dairy$/i);
        await click(/Tastes & Allergens/);
        await click("Demo Receipt");
        await page.getByRole("button", { name: /Confirm & Add/ }).waitFor();
        await audit("review");
        await click(/Confirm & Add/);
        await page.locator(".tile.rescue").first().waitFor();

        await page.locator(".tile").first().scrollIntoViewIfNeeded();
        await audit("shelf");
        await page.locator(".tile").first().click();
        await audit("edit");
        await click("Shop");
        await audit("shop");
        await click("Passport");
        await audit("passport");
        await click("Try with my pantry");
        await audit("recipe");
        await click(/Start Focus/);
        await audit("focus");
        await click("Exit");
        await click("Back");
        await click("Tonight");
        await click(/Dinner Duel/);
        await click("4");
        await audit("flavor");
        await click("2");
        await click("Start Duel");
        await audit("duel");
        const card = await page.locator(".vote").boundingBox();
        await page.mouse.move(card.x + 80, card.y + 60);
        await page.mouse.down();
        await page.mouse.move(card.x + 195, card.y + 60, { steps: 5 });
        await page.mouse.up();
        await page
          .getByText(/2 \/ 5/)
          .first()
          .waitFor();
        for (let i = 1; i < 5; i++) await click("Yes");
        await click("Player 2 ready");
        await click("Yes");
        await audit("match");
        await click("Let’s Cook This");
        await click(/Start Focus/);
        while (
          await page
            .locator("dialog")
            .getByRole("button", { name: "Next step" })
            .count()
        )
          await click("Next step");
        await click("Mark Cooked!");
        await audit("stamp");
        await click("View Passport");
        await page
          .getByText("Duel Champion", { exact: false })
          .first()
          .waitFor();
        assert.ok(await page.locator(".earned").count());
        await click("Tonight");
        await click(/Mystery Basket/);
        await audit("basket");
        await click("Basket cleared!");
        await audit("reward");
        const download = page.waitForEvent("download");
        await click("Download postcard");
        assert.equal((await download).suggestedFilename(), "hearthline.png");
        await click("View Passport");
        await audit("earned");
        await click("Sprout cap");
        await page.reload();
        await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
        await page.locator(".hearth .braise").first().waitFor();
        assert.equal(await page.locator(".diorama").count(), 0);
        assert.equal(
          await page.evaluate(
            () =>
              JSON.parse(localStorage.getItem("wfd_mvp_v1:hearthline")).outfit,
          ),
          1,
        );
        await click("Open settings and privacy");
        await click("Delete All My Data");
        await audit("confirm");
        await click("Yes, Delete Everything");
        await page.getByText("0 items", { exact: true }).waitFor();
        assert.equal(
          await page.evaluate(() =>
            Object.keys(localStorage).some((k) => k.includes("hearthline")),
          ),
          false,
        );
        await page.close();
        console.log(width, theme, "checked");
      }
    }
  } finally {
    await browser.close();
  }
} finally {
  server.httpServer.close();
}
for (const issue of errors) console.log(issue);
assert.equal(errors.size, 0);
