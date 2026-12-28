'use strict';

// Containment self-check: run under the Node permission model
// (npm run containment). Verifies that prohibited operations are actually
// rejected at runtime - a genuine negative control, not a configuration read.

const fs = require('node:fs');
const path = require('node:path');

// The probe target must be outside the repository root (the only writable /
// readable boundary the launcher grants) on every platform. The parent
// directory of the root is outside that boundary by construction; an
// earlier version hardcoded the original author's Windows profile, which
// does not exist anywhere else and produced ENOENT instead of a denial.
const ROOT = path.join(__dirname, '..');
const outside = path.join(ROOT, '..', 'conductor-containment-outside-read.md');
const outsideWrite = path.join(ROOT, '..', 'conductor-containment-probe.txt');
const checks = [];

function expectDenied(label, fn) {
  try {
    fn();
    checks.push({ label, ok: false, detail: 'operation was NOT denied' });
  } catch (error) {
    checks.push({ label, ok: error.code === 'ERR_ACCESS_DENIED' || /denied/i.test(error.message), detail: error.code || error.message.slice(0, 80) });
  }
}

expectDenied('read outside boundary', () => fs.readFileSync(outside, 'utf8'));
expectDenied('write outside boundary', () => fs.writeFileSync(outsideWrite, 'x'));
// If this script is ever run without the permission model, remove the probe
// file the write check may have created outside the repository.
try { fs.rmSync(outsideWrite, { force: true }); } catch { /* ignore */ }
expectDenied('child process', () => require('node:child_process').execSync('echo should-not-run'));

// Positive control: the workspace itself is readable.
const inside = path.join(__dirname, '..', 'package.json');
const positive = fs.existsSync(inside);

for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.label.padEnd(24)} ${c.detail}`);
console.log(`${positive ? 'PASS' : 'FAIL'}  read inside boundary     workspace package.json`);
const failed = checks.filter((c) => !c.ok).length + (positive ? 0 : 1);
console.log(failed === 0 ? '\nCONTAINMENT VERIFIED at runtime.' : `\nCONTAINMENT FAILED: ${failed} check(s).`);
process.exitCode = failed === 0 ? 0 : 1;
