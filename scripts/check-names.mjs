#!/usr/bin/env node
// Fails when a published file names the environment of one company. Pass the words as
// arguments or in FORBIDDEN_NAMES, so that this repository does not hold them either:
//   FORBIDDEN_NAMES="corp.example,team-x" node scripts/check-names.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const words = [
  ...process.argv.slice(2),
  ...(process.env.FORBIDDEN_NAMES ?? '').split(','),
]
  .map(w => w.trim().toLowerCase())
  .filter(Boolean);
if (!words.length) {
  console.error('Give at least one word: a check without words cannot fail.');
  process.exit(2);
}
const files = execFileSync(
  'git',
  ['ls-files', '--cached', '--others', '--exclude-standard'],
  { encoding: 'utf8' },
)
  .split('\n')
  .filter(f => f && f !== 'yarn.lock');
let found = 0;
for (const f of files) {
  readFileSync(f, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      const word = words.find(w => line.toLowerCase().includes(w));
      if (word) {
        found++;
        console.log(`${f}:${i + 1}: ${word}`);
      }
    });
}
console.log(`${files.length} files checked, ${found} hits`);
process.exit(found ? 1 : 0);
