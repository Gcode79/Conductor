'use strict';

// CLI for one authorized anonymous qualification run.
//
// Usage: node scripts/iso/qualification-run-r23.js
//
// There are deliberately no path, route, budget or deadline arguments. The
// authorization artifact, the key and the consumption directory are fixed inside
// src/harness/qualification-authorization.js, so a caller cannot point this
// process at an artifact it controls or raise a limit.
//
// Exit codes: 0 correlated, 7 authorization refused, 8 results directory refused,
// 9 launch or correlation failure.

const run = require('./qualification-run.js');

function main(argv) {
  const extra = argv.slice(2);
  if (extra.length > 0) {
    process.stderr.write(JSON.stringify({ ok: false, code: 'ARGUMENTS_REFUSED', detail: extra.join(' ') }) + '\n');
    return 7;
  }
  const result = run.runQualification({ readinessTimeoutMs: 300000, skipPreflight: false });
  process.stdout.write(JSON.stringify(result) + '\n');
  if (result.ok) return 0;
  if (String(result.code).startsWith('AUTHORIZATION_')) return 7;
  if (String(result.code).startsWith('RESULTS_DIR_')) return 8;
  return 9;
}

if (require.main === module) {
  process.exit(main(process.argv));
}

module.exports = { main };
