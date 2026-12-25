'use strict';

// In-process test runner: requires every *.test.js file in one process so the
// suite can execute under the strict Node --permission containment (the built-in
// `node --test` runner spawns child processes, which containment correctly denies).
// node:test still reports per-test results and sets a non-zero exit on failure.

const fs = require('node:fs');
const path = require('node:path');

// The suite exercises workflow mechanics without an accountability context, so
// the runner declares the test-mode opt-in once for the whole process. Production
// entry points never set this, so the accountability gate stays fail-closed there.
process.env.CONDUCTOR_TEST_MODE = '1';

const testDir = path.join(__dirname, '..', 'test');
const files = fs.readdirSync(testDir).filter((f) => f.endsWith('.test.js')).sort();
if (files.length === 0) {
  console.error('no test files found in', testDir);
  process.exit(1);
}
console.log(`# in-process suite: ${files.join(', ')}`);
for (const f of files) require(path.join(testDir, f));
