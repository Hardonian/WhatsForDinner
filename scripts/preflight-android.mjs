#!/usr/bin/env node
/**
 * One-command Android / Play Store release preflight for Hearthline (mobile-mvp).
 *
 * Runs:
 *   1. TypeScript typecheck (`npm run typecheck`)
 *   2. ESLint (`npm run lint`)
 *   3. Unit tests (`npm test`)
 *   4. Production build (`npm run build`)
 *   5. Dist security & broken-asset audit (`node tests/audit-dist.mjs`)
 *   6. Service worker (`dist/sw.js`) update-safety verification
 *   7. Capacitor config (`capacitor.config.ts`) & Android SDK target check
 *   8. Launcher/adaptive/splash asset readiness check
 *   9. Prints exact remaining manual release steps
 */

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const mobileDir = path.join(repoRoot, "mobile-mvp");
const isWin = process.platform === "win32";
const npmCmd = isWin ? "npm.cmd" : "npm";

function fail(message) {
  console.error(`\n[FAIL] ${message}`);
  process.exit(1);
}

function runStep(label, command, args, cwd = mobileDir) {
  console.log(`\n==> ${label}`);
  const useCmdWrapper = isWin && command.endsWith(".cmd");
  const bin = useCmdWrapper ? process.env.ComSpec || "cmd.exe" : command;
  const binArgs = useCmdWrapper ? ["/d", "/s", "/c", command, ...args] : args;
  const result = spawnSync(bin, binArgs, {
    cwd,
    stdio: "inherit",
    shell: false,
  });
  if (result.error) {
    fail(`${label} failed to start: ${result.error.message}`);
  }
  if (result.status !== 0) {
    fail(`${label} exited with code ${result.status}`);
  }
  console.log(`[PASS] ${label}`);
}

if (!fs.existsSync(mobileDir)) {
  fail(`mobile-mvp directory not found at ${mobileDir}`);
}

console.log("=== Hearthline Android Release Preflight ===");

// 1-4: Core quality gates + production build
runStep("TypeScript typecheck", npmCmd, ["run", "typecheck"]);
runStep("ESLint", npmCmd, ["run", "lint"]);
runStep("Unit tests (allergen fail-closed + parity + back-button)", npmCmd, [
  "test",
]);
runStep("Production Vite build", npmCmd, ["run", "build"]);

// 5: Zero-secret & broken-asset dist scan
runStep("Dist security & asset audit", process.execPath, [
  path.join(mobileDir, "tests", "audit-dist.mjs"),
]);

// 6: Verify dist/sw.js update safety
console.log("\n==> Service Worker update-safety check (dist/sw.js)");
const swPath = path.join(mobileDir, "dist", "sw.js");
if (!fs.existsSync(swPath)) {
  fail("dist/sw.js was not emitted by production build");
}
const swSource = fs.readFileSync(swPath, "utf8");
const swChecks = [
  { name: "versioned CACHE_NAME", re: /const CACHE_NAME = "wfd-mobile-mvp-[a-f0-9]{10}";/ },
  { name: "cache reload on precache", re: /cache:\s*"reload"/ },
  { name: "self.skipWaiting()", re: /self\.skipWaiting\(\)/ },
  { name: "self.clients.claim()", re: /self\.clients\.claim\(\)/ },
  { name: "stale cache cleanup", re: /caches\.delete\(key\)/ },
  { name: "SKIP_WAITING message hook", re: /SKIP_WAITING/ },
];
for (const check of swChecks) {
  if (!check.re.test(swSource)) {
    fail(`dist/sw.js missing required update behavior: ${check.name}`);
  }
}
console.log("[PASS] dist/sw.js verified (versioned hash, reload precache, skipWaiting, clients.claim, old-cache cleanup).");

// 7: Verify capacitor.config.ts & optional android/ directory
console.log("\n==> Capacitor & Android config audit");
const capConfigPath = path.join(mobileDir, "capacitor.config.ts");
if (!fs.existsSync(capConfigPath)) {
  fail("mobile-mvp/capacitor.config.ts not found");
}
const capSource = fs.readFileSync(capConfigPath, "utf8");
const capChecks = [
  { name: 'appId = "com.hardonian.whatsfordinner"', re: /appId:\s*"com\.hardonian\.whatsfordinner"/ },
  { name: 'appName = "Hearthline"', re: /appName:\s*"Hearthline"/ },
  { name: 'webDir = "dist"', re: /webDir:\s*"dist"/ },
  { name: 'androidScheme = "https"', re: /androidScheme:\s*"https"/ },
  { name: "allowMixedContent = false", re: /allowMixedContent:\s*false/ },
  { name: "adjustMarginsForEdgeToEdge", re: /adjustMarginsForEdgeToEdge:/ },
  { name: "StatusBar plugin config", re: /StatusBar:\s*\{/ },
  { name: "SplashScreen plugin config", re: /SplashScreen:\s*\{/ },
];
for (const check of capChecks) {
  if (!check.re.test(capSource)) {
    fail(`capacitor.config.ts missing required setting: ${check.name}`);
  }
}
console.log("[PASS] mobile-mvp/capacitor.config.ts verified.");

const androidDir = path.join(mobileDir, "android");
const hasAndroidShell = fs.existsSync(androidDir);
if (hasAndroidShell) {
  const varsPath = path.join(androidDir, "variables.gradle");
  if (fs.existsSync(varsPath)) {
    const varsText = fs.readFileSync(varsPath, "utf8");
    const minSdk = Number(varsText.match(/minSdkVersion\s*=\s*(\d+)/)?.[1] ?? 0);
    const targetSdk = Number(varsText.match(/targetSdkVersion\s*=\s*(\d+)/)?.[1] ?? 0);
    if (minSdk < 24 || targetSdk < 35) {
      fail(`android/variables.gradle SDK mismatch: minSdk=${minSdk} (need >=24), targetSdk=${targetSdk} (need >=35)`);
    }
    console.log(`[PASS] android/variables.gradle SDK targets OK (minSdk=${minSdk}, targetSdk=${targetSdk}).`);
  }
} else {
  console.log("[INFO] mobile-mvp/android/ is not initialized yet (expected before first `npx cap add android`).");
}

// 8: Verify bundled icons, high-res Play raster assets, screenshots & static legal pages
console.log("\n==> Icon, Adaptive Raster, Splash, Screenshot & Legal Page check");
const requiredPublicAssets = [
  "public/icon.svg",
  "public/icon-192.png",
  "public/icon-512.png",
  "public/icon-maskable-512.png",
  "public/legal/privacy.html",
  "public/legal/delete-account.html",
  "assets/icon-foreground.svg",
  "assets/icon-background.svg",
  "assets/splash-light.svg",
  "assets/splash-dark.svg",
  "assets/feature-graphic.svg",
];
for (const rel of requiredPublicAssets) {
  const full = path.join(mobileDir, rel);
  if (!fs.existsSync(full) || fs.statSync(full).size === 0) {
    fail(`Missing or empty asset: mobile-mvp/${rel}`);
  }
}

function assertPngDimensions(rel, expectedW, expectedH) {
  const full = path.join(mobileDir, rel);
  if (!fs.existsSync(full)) {
    fail(`Missing raster asset: mobile-mvp/${rel}`);
  }
  const buf = fs.readFileSync(full);
  if (buf.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") {
    fail(`Invalid PNG header: mobile-mvp/${rel}`);
  }
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  if (w !== expectedW || h !== expectedH) {
    fail(`PNG dimension mismatch for mobile-mvp/${rel}: expected ${expectedW}x${expectedH}, got ${w}x${h}`);
  }
}

assertPngDimensions("assets/icon-only.png", 1024, 1024);
assertPngDimensions("assets/icon-foreground.png", 1024, 1024);
assertPngDimensions("assets/icon-background.png", 1024, 1024);
assertPngDimensions("assets/splash.png", 2732, 2732);
assertPngDimensions("assets/splash-dark.png", 2732, 2732);
assertPngDimensions("assets/feature-graphic.png", 1024, 500);

const screenshotNames = [
  "01-tonight-5pm-pick-light.png",
  "02-fridge-board-expanded.png",
  "03-squad-dinner-duel-setup.png",
  "04-dinner-duel-winner.png",
  "05-focus-cook-mode-dark.png",
  "06-shopping-list-and-privacy.png",
];
for (const shot of screenshotNames) {
  assertPngDimensions(`play-store/screenshots/${shot}`, 1080, 2340);
}
console.log("[PASS] All PWA icons, high-res Play rasters (1024/2732/1024x500), 6 screenshots (1080x2340), and static legal pages verified.");

// Check compliance doc
const complianceDoc = path.join(repoRoot, "docs", "PLAY_STORE_READY.md");
if (!fs.existsSync(complianceDoc)) {
  fail("Missing docs/PLAY_STORE_READY.md");
}
console.log("[PASS] docs/PLAY_STORE_READY.md present.");

// 9: Print exact remaining manual steps
console.log("\n============================================================");
console.log("PREFLIGHT PASSED (exit 0) — Remaining Manual Release Steps:");
console.log("============================================================");
console.log(
  hasAndroidShell
    ? "1. Sync Android shell & verify 60 FPS on physical Android device:\n   cd mobile-mvp && npx cap sync android && cd android && ./gradlew bundleRelease"
    : "1. Initialize/sync Android shell & verify 60 FPS on physical Android device:\n   cd mobile-mvp && npm install --no-save @capacitor/core @capacitor/cli @capacitor/android @capacitor/app @capacitor/status-bar @capacitor/splash-screen && npx cap add android && npx cap sync android",
);
console.log(
  "2. Host static legal URLs over HTTPS & wire env vars:\n   npx vercel deploy mobile-mvp/dist --prod  # then set VITE_PRIVACY_POLICY_URL & VITE_DATA_DELETION_URL",
);
console.log(
  "3. Sign release .aab with your local (uncommitted) Play App Signing upload keystore;\n   before flipping VITE_WFD_DATA_MODE=live, run staging RLS audit (NEVER prod):\n   SUPABASE_ENV=staging STAGING_SUPABASE_URL=... STAGING_SUPABASE_PUBLISHABLE_KEY=... STAGING_USER_A_EMAIL=... STAGING_USER_A_PASSWORD=... STAGING_USER_B_EMAIL=... STAGING_USER_B_PASSWORD=... node scripts/audit-rls-two-user-prefs.mjs\n",
);
