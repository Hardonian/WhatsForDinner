#!/usr/bin/env node
/**
 * Validates the canonical Supabase migration layout.
 *
 * The repo has two Supabase layers plus separate, explicitly allowlisted
 * systems:
 *   - apps/web/supabase/migrations: incremental migrations for the web app (active)
 *   - supabase/migrations/99999999999999_master_consolidated_schema.sql:
 *     bootstrap/master schema for fresh databases
 *   - whats-for-dinner/supabase/migrations: legacy app migrations
 *   - infra/supabase/migrations: infrastructure metrics
 *   - packages/server/db/migrations: server-owned SQL migrations
 *   - prisma/migrations: Prisma's migration engine (not Supabase SQL)
 *
 * The guardrail fails if a new, unlisted migration directory appears or if
 * the active/master layers are missing. Legacy systems are allowed but must
 * be deliberate, not accidental duplicates.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const ACTIVE = path.join(ROOT, 'apps/web/supabase/migrations');
const MASTER = path.join(
  ROOT,
  'supabase/migrations/99999999999999_master_consolidated_schema.sql'
);
const LEGACY = [
  path.join(ROOT, 'whats-for-dinner/supabase/migrations'),
  path.join(ROOT, 'infra/supabase/migrations'),
  path.join(ROOT, 'packages/server/db/migrations'),
  path.join(ROOT, 'prisma/migrations'),
];
const KNOWN = new Set([ACTIVE, path.join(ROOT, 'supabase/migrations'), ...LEGACY]);

function fail(message) {
  console.error(`❌ ${message}`);
  process.exit(1);
}

function ok(message) {
  console.log(`✓ ${message}`);
}

function findMigrationDirs(dir, depth = 0, out = []) {
  if (depth > 6) return out;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.name === 'migrations') out.push(full);
    findMigrationDirs(full, depth + 1, out);
  }
  return out;
}

function main() {
  if (!fs.existsSync(ACTIVE)) fail(`Active migrations directory not found: ${ACTIVE}`);
  if (!fs.existsSync(MASTER)) fail(`Master schema not found: ${MASTER}`);

  const activeFiles = fs.readdirSync(ACTIVE).filter((file) => file.endsWith('.sql'));
  if (activeFiles.length === 0) fail(`No SQL migrations in ${ACTIVE}`);
  ok(`Active migrations: ${path.relative(ROOT, ACTIVE)} (${activeFiles.length} files)`);

  const master = fs.readFileSync(MASTER, 'utf8');
  if (!/MASTER CONSOLIDATED SCHEMA/i.test(master)) {
    fail('Master schema is missing its canonical header');
  }
  if (!/CREATE TABLE/i.test(master)) {
    fail('Master schema contains no CREATE TABLE statements');
  }
  ok(`Master schema: ${path.relative(ROOT, MASTER)}`);

  const allDirs = findMigrationDirs(ROOT);
  const unexpected = allDirs.filter((dir) => !KNOWN.has(dir));
  if (unexpected.length > 0) {
    fail(
      `Unexpected migration directories:\n  ${unexpected.join('\n  ')}\n` +
        'Consolidate them or add them to the allowlist in this script.'
    );
  }
  ok(`Migration systems: ${KNOWN.size} canonical/allowlisted directories`);

  const duplicates = activeFiles.filter(
    (file, index) => activeFiles.indexOf(file) !== index
  );
  if (duplicates.length > 0) {
    fail(`Duplicate migration filenames in ${ACTIVE}: ${duplicates.join(', ')}`);
  }

  if (activeFiles.includes(path.basename(MASTER))) {
    fail('Master schema is mixed into the active incremental migrations directory');
  }

  for (const dir of LEGACY) {
    if (fs.existsSync(dir) && !fs.existsSync(path.join(dir, 'README.md'))) {
      console.warn(
        `⚠️  Legacy migration system has no README: ${path.relative(ROOT, dir)}`
      );
    }
  }

  console.log('\n✅ Migration layout is canonical.');
}

main();