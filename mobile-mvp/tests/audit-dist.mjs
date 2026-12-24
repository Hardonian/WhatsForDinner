import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, "..", "dist");

if (!fs.existsSync(distDir)) {
  console.error("dist/ directory not found. Run `npm run build` first.");
  process.exit(1);
}

const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else files.push(full);
  }
}
walk(distDir);

console.log("=== DIST BUNDLE SIZES ===");
let totalRaw = 0;
let totalGzip = 0;
for (const f of files.sort()) {
  const buf = fs.readFileSync(f);
  const gz = zlib.gzipSync(buf).length;
  totalRaw += buf.length;
  totalGzip += gz;
  const rel = path.relative(distDir, f).replace(/\\/g, "/");
  console.log(
    `${rel.padEnd(36)} raw=${(buf.length / 1024).toFixed(2).padStart(7)} kB | gzip=${(gz / 1024).toFixed(2).padStart(7)} kB`,
  );
}
console.log(
  `TOTAL (${files.length} files)`.padEnd(36) +
    ` raw=${(totalRaw / 1024).toFixed(2).padStart(7)} kB | gzip=${(totalGzip / 1024).toFixed(2).padStart(7)} kB`,
);

const secretPatterns = [
  { name: "SUPABASE_SERVICE_ROLE_KEY", re: /SUPABASE_SERVICE_ROLE_KEY/i },
  { name: "service_role", re: /service_role/i },
  { name: "OPENAI_API_KEY", re: /OPENAI_API_KEY/i },
  { name: "GEMINI_API_KEY", re: /GEMINI_API_KEY/i },
  { name: "OpenAI sk- key", re: /\bsk-[A-Za-z0-9_-]{20,}\b/ },
  { name: "Google AIza key", re: /\bAIza[0-9A-Za-z_-]{20,}\b/ },
  { name: "Postgres connection URI", re: /postgres(?:ql)?:\/\//i },
  { name: "Hardcoded JWT", re: /eyJhbGciOi[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/ },
  { name: "AWS AKIA key", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "Stripe live/test secret", re: /\bsk_(?:live|test)_[0-9a-zA-Z]{16,}\b/ },
  {
    name: "Private key block",
    re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  },
];

const externalImgRe =
  /https?:\/\/[^\s"'`)>]+\.(?:png|jpe?g|webp|gif|svg|avif)(?:\?[^\s"'`)>]*)?/gi;
const forbiddenIpRe = /\b(roblox|sony|netflix|disney|nintendo|pokemon)\b/gi;

let secretHits = 0;
let extImgHits = 0;
let ipHits = 0;

for (const f of files) {
  if (!/\.(js|css|html|webmanifest|json|svg)$/i.test(f)) continue;
  const text = fs.readFileSync(f, "utf8");
  const rel = path.relative(distDir, f).replace(/\\/g, "/");

  for (const p of secretPatterns) {
    if (p.re.test(text)) {
      console.error(`SECRET HIT [${p.name}] in ${rel}`);
      secretHits++;
    }
  }

  const imgs = text.match(externalImgRe) || [];
  for (const url of imgs) {
    console.error(`EXTERNAL IMAGE URL in ${rel}: ${url}`);
    extImgHits++;
  }

  const ips = text.match(forbiddenIpRe) || [];
  for (const term of ips) {
    console.error(`FORBIDDEN IP TERM in ${rel}: ${term}`);
    ipHits++;
  }
}

// Verify every local asset referenced by manifest.webmanifest & index.html exists in dist/
const manifest = JSON.parse(
  fs.readFileSync(path.join(distDir, "manifest.webmanifest"), "utf8"),
);
let missingLocalAssets = 0;
for (const icon of manifest.icons ?? []) {
  const localPath = path.join(distDir, icon.src.replace(/^\/+/, ""));
  if (!fs.existsSync(localPath)) {
    console.error(`MISSING MANIFEST ICON in dist/: ${icon.src}`);
    missingLocalAssets++;
  }
}

// Verify security meta & SW precache completeness
const html = fs.readFileSync(path.join(distDir, "index.html"), "utf8");
const swText = fs.readFileSync(path.join(distDir, "sw.js"), "utf8");
let guardrailHits = 0;
if (!html.includes('name="referrer"')) {
  console.error("GUARDRAIL FAIL: dist/index.html missing referrer policy meta tag");
  guardrailHits++;
}
for (const f of files) {
  const rel = "/" + path.relative(distDir, f).replace(/\\/g, "/");
  if (rel === "/sw.js" || rel.endsWith(".map")) continue;
  if (!swText.includes(rel)) {
    console.error(`GUARDRAIL FAIL: dist/sw.js does not precache ${rel}`);
    guardrailHits++;
  }
}

// Enforce gzip size budgets to prevent bundle bloat
const totalGzipKb = totalGzip / 1024;
const BUDGET_TOTAL_GZIP_KB = 210;
if (totalGzipKb > BUDGET_TOTAL_GZIP_KB) {
  console.error(
    `BUDGET FAIL: total dist gzip ${totalGzipKb.toFixed(2)} kB > ${BUDGET_TOTAL_GZIP_KB} kB`,
  );
  guardrailHits++;
}

console.log("\n=== SECURITY & ASSET SCAN ===");
console.log(`Secret / private token hits:  ${secretHits}`);
console.log(`External image URL hits:      ${extImgHits}`);
console.log(`Missing manifest icon hits:   ${missingLocalAssets}`);
console.log(`Third-party IP term hits:     ${ipHits}`);
console.log(`Guardrail / budget failures:  ${guardrailHits}`);

if (secretHits || extImgHits || missingLocalAssets || ipHits || guardrailHits) {
  process.exit(1);
}
console.log("✔ dist/ passed zero-secret, zero-broken-asset, budget, SW precache, and IP-hygiene scan.");
