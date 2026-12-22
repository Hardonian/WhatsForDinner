#!/usr/bin/env node
/**
 * Renders pixel-accurate high-resolution Play Store & Capacitor raster PNG assets
 * from Hearthline's original vector SVG sources using headless Chromium (Playwright).
 *
 * Outputs (in mobile-mvp/assets/):
 *   - icon-only.png        (1024x1024, opaque Ember square + centered Braise mark)
 *   - icon-foreground.png  (1024x1024, transparent bg, 66% safe-zone adaptive foreground)
 *   - icon-background.png  (1024x1024, opaque #D94F30 Ember)
 *   - splash.png           (2732x2732, opaque #FAF7F2 Warm Linen light splash)
 *   - splash-dark.png      (2732x2732, opaque #161412 Hearth Charcoal dark splash)
 *   - feature-graphic.png  (1024x500, opaque Play Store Feature Graphic)
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const mobileDir = path.join(repoRoot, "mobile-mvp");
const assetsDir = path.join(mobileDir, "assets");

const require = createRequire(path.join(mobileDir, "package.json"));
const { chromium } = require("playwright");

function readSvg(relPath) {
  return fs.readFileSync(path.join(mobileDir, relPath), "utf8");
}

function fullBleedIconOnlySvg() {
  // Full-bleed square Ember background so Play Store / Android adaptive masks never show corner seams.
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="1024" height="1024">
<rect width="100" height="100" fill="#D94F30"/>
<g transform="translate(8 8) scale(0.84)">
  <g fill="#FFF6DE">
    <path d="M23 51H77V60Q76 79 60 79H40Q24 79 23 60ZM17 54H83V60H17Z"/>
    <rect x="20" y="42" width="60" height="6" rx="3"/>
    <path d="M53 10Q55 23 67 25Q55 27 53 39Q50 27 39 25Q50 23 53 10"/>
    <path d="M34 37Q26 33 33 26M70 36Q65 33 70 29" fill="none" stroke="#FFF6DE" stroke-width="4" stroke-linecap="round"/>
  </g>
  <path d="M34 59Q35 69 45 70" stroke="#E89063" fill="none" stroke-width="4" stroke-linecap="round"/>
</g>
</svg>`;
}

const JOBS = [
  {
    name: "icon-only.png",
    svg: fullBleedIconOnlySvg(),
    width: 1024,
    height: 1024,
    transparent: false,
  },
  {
    name: "icon-foreground.png",
    svg: readSvg("assets/icon-foreground.svg"),
    width: 1024,
    height: 1024,
    transparent: true,
  },
  {
    name: "icon-background.png",
    svg: readSvg("assets/icon-background.svg"),
    width: 1024,
    height: 1024,
    transparent: false,
  },
  {
    name: "splash.png",
    svg: readSvg("assets/splash-light.svg"),
    width: 2732,
    height: 2732,
    transparent: false,
  },
  {
    name: "splash-dark.png",
    svg: readSvg("assets/splash-dark.svg"),
    width: 2732,
    height: 2732,
    transparent: false,
  },
  {
    name: "feature-graphic.png",
    svg: readSvg("assets/feature-graphic.svg"),
    width: 1024,
    height: 500,
    transparent: false,
  },
];

function readPngInfo(filePath) {
  const buf = fs.readFileSync(filePath);
  const sig = buf.subarray(0, 8).toString("hex");
  if (sig !== "89504e470d0a1a0a") {
    throw new Error(`Invalid PNG signature in ${filePath}`);
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    bytes: buf.length,
  };
}

let browser;
try {
  browser = await chromium
    .launch({ channel: "chrome" })
    .catch(() => chromium.launch());

  for (const job of JOBS) {
    // Use deviceScaleFactor=2 for 2732x2732 so viewport stays compact (1366x1366) while rendering exact 2732x2732 crisp vectors.
    const scale = job.width >= 2000 ? 2 : 1;
    const vpWidth = job.width / scale;
    const vpHeight = job.height / scale;

    const context = await browser.newContext({
      viewport: { width: vpWidth, height: vpHeight },
      deviceScaleFactor: scale,
    });
    const page = await context.newPage();

    const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body {
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: ${job.transparent ? "transparent" : "none"};
  }
  svg {
    display: block;
    width: 100vw;
    height: 100vh;
  }
</style>
</head>
<body>${job.svg}</body>
</html>`;

    await page.setContent(html, { waitUntil: "load" });
    const outPath = path.join(assetsDir, job.name);
    await page.screenshot({
      path: outPath,
      type: "png",
      omitBackground: job.transparent,
    });
    await context.close();

    const info = readPngInfo(outPath);
    if (info.width !== job.width || info.height !== job.height) {
      throw new Error(
        `Dimension mismatch for ${job.name}: expected ${job.width}x${job.height}, got ${info.width}x${info.height}`,
      );
    }
    console.log(
      `[OK] mobile-mvp/assets/${job.name.padEnd(20)} ${info.width}x${info.height} (${(info.bytes / 1024).toFixed(1)} kB)`,
    );
  }
} finally {
  await browser?.close();
}
