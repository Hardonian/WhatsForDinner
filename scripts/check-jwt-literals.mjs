#!/usr/bin/env node
import { spawnSync } from 'node:child_process';

const staged = process.argv[2] === '--staged';
const pattern = 'eyJ[A-Za-z0-9_-]{8,}\\.eyJ[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]+';
const options = ['grep', '--line-number', '--only-matching', '--text', '-z', '-E'];
const target = staged ? ['--cached'] : [];
const revision = staged ? [] : ['HEAD'];

const result = spawnSync('git', [...options, ...target, '-e', pattern, ...revision], {
  encoding: 'utf8',
  maxBuffer: 16 * 1024 * 1024,
});

if (result.error || (result.status !== 0 && result.status !== 1)) {
  console.error('JWT scan could not read the selected Git snapshot.');
  process.exit(2);
}

const findings = new Set();
for (const match of result.stdout.matchAll(/([^\0]+)\0(\d+)\0[^\n]*\n/g)) {
  const [, path, line] = match;
  findings.add(`${path.replace(/^HEAD:/, '')}:${line}: JWT literal`);
}

for (const finding of findings) console.error(finding);
console.log(`JWT scan: ${findings.size} findings`);
process.exitCode = findings.size ? 1 : 0;
