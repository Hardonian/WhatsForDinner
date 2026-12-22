#!/usr/bin/env node
/**
 * Validates the repository OpenAPI spec. Prefers openapi.json, then the YAML
 * variants. JSON is parsed strictly; YAML is checked for the required top-level
 * keys because the repo does not ship a YAML parser in this script.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const CANDIDATES = ['openapi.json', 'openapi.yaml', 'docs/openapi.yaml'];

function fail(message) {
  console.error(`❌ ${message}`);
  process.exit(1);
}

const found = CANDIDATES.map((file) => path.join(ROOT, file)).find((file) =>
  fs.existsSync(file)
);
if (!found) fail('No OpenAPI spec found (openapi.json, openapi.yaml, or docs/openapi.yaml)');

const relative = path.relative(ROOT, found);
if (found.endsWith('.json')) {
  try {
    const spec = JSON.parse(fs.readFileSync(found, 'utf8'));
    if (!spec.openapi && !spec.swagger) fail(`${relative} is missing an openapi/swagger version`);
    if (!spec.paths || typeof spec.paths !== 'object') {
      fail(`${relative} is missing a paths object`);
    }
    console.log(`✓ OpenAPI JSON: ${relative} (${Object.keys(spec.paths).length} paths)`);
  } catch (error) {
    fail(`Invalid OpenAPI JSON: ${error.message}`);
  }
} else {
  const text = fs.readFileSync(found, 'utf8');
  if (!/^openapi:/m.test(text) || !/^paths:/m.test(text)) {
    fail(`${relative} is missing openapi: and paths: top-level keys`);
  }
  console.log(`✓ OpenAPI YAML: ${relative}`);
}