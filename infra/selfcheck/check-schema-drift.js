#!/usr/bin/env node
/**
 * Checks that the schema baseline exists and is separated from the active
 * incremental migrations. This is the guardrail for the bootstrap master
 * schema plus the web app's migration directory.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const MASTER = path.join(
  ROOT,
  'supabase/migrations/99999999999999_master_consolidated_schema.sql'
);
const ACTIVE = path.join(ROOT, 'apps/web/supabase/migrations');

function fail(message) {
  console.error(`❌ ${message}`);
  process.exit(1);
}

if (!fs.existsSync(MASTER)) fail(`Master schema not found: ${MASTER}`);
if (!fs.existsSync(ACTIVE)) fail(`Active migrations directory not found: ${ACTIVE}`);

const master = fs.readFileSync(MASTER, 'utf8');
const tables = (master.match(/CREATE TABLE/gi) || []).length;
if (tables < 5) fail(`Master schema looks incomplete (${tables} CREATE TABLE statements)`);
if (!/MASTER CONSOLIDATED SCHEMA/i.test(master)) {
  fail('Master schema is missing its canonical header');
}

const active = fs.readdirSync(ACTIVE).filter((file) => file.endsWith('.sql'));
if (active.length === 0) fail(`No SQL migrations in ${ACTIVE}`);
if (active.includes(path.basename(MASTER))) {
  fail('Master schema is mixed into active migrations');
}

console.log(`✓ Master schema: ${tables} CREATE TABLE statements`);
console.log(`✓ Active migrations: ${active.length} SQL files`);
console.log('✅ Schema baseline is present and separated from incremental migrations.');