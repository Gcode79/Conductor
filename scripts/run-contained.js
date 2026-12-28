'use strict';

// Portable containment launcher.
//
// Replaces the previous npm scripts, which hardcoded the original author's
// Windows profile (C:/Users/josho/Conductor/Beta-0.2A/*) in every
// --allow-fs-* flag and therefore failed on every other machine. This
// launcher (running uncontained, like npm itself) re-executes the target
// script under the Node permission model with paths derived from this
// repository's actual location, so the containment boundary for the work
// itself is unchanged:
//
//   node scripts/run-contained.js test         (child processes allowed:
//                                               the suite spawns brokers)
//   node scripts/run-contained.js demo
//   node scripts/run-contained.js benchmark
//   node scripts/run-contained.js containment
//   node scripts/run-contained.js cli [args...]
//
// Extra arguments after the target are passed through to the target script
// (a leading `--` separator, as used by `npm run cli -- ...`, is stripped).

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');

const TARGETS = Object.freeze({
  test: { script: path.join('scripts', 'run-tests.js'), allowChildProcess: true },
  demo: { script: path.join('scripts', 'demo.js'), allowChildProcess: false },
  benchmark: { script: path.join('scripts', 'benchmark.js'), allowChildProcess: false },
  containment: { script: path.join('scripts', 'verify-containment.js'), allowChildProcess: false },
  cli: { script: path.join('scripts', 'conductor-cli.js'), allowChildProcess: false }
});

function usage() {
  console.error('usage: node scripts/run-contained.js <test|demo|benchmark|containment|cli> [args...]');
}

const [target, ...rest] = process.argv.slice(2);
const args = rest[0] === '--' ? rest.slice(1) : rest;

if (!target || !TARGETS[target]) {
  usage();
  process.exit(2);
}

const major = Number((process.version.match(/^v(\d+)/) || [])[1]);
if (!Number.isInteger(major) || major < 26) {
  console.error(
    `error: Conductor requires Node.js >= 26 (found ${process.version}).\n` +
    'Install Node 26 LTS from https://nodejs.org/ and re-run. The permission-model\n' +
    'semantics and APIs used here are not reliable on older versions.'
  );
  process.exit(1);
}

// Native separators: Node's permission matching on Windows does not match
// forward-slash globs against backslash-resolved paths (the contained child
// then dies instantly with ERR_ACCESS_DENIED), observed in CI 2026-12-28.
const rootGlob = ROOT + path.sep + '*';
const flags = [
  '--permission',
  `--allow-fs-read=${rootGlob}`,
  `--allow-fs-write=${rootGlob}`
];
if (TARGETS[target].allowChildProcess) {
  // The test suite spawns the file broker and contained child processes as
  // part of what it verifies; that grant is scoped to the test target only.
  flags.push('--allow-child-process');
}
if (target === 'test') {
  // A few accountability tests historically read the operator's Kilo config.
  // Grant read access only when that directory actually exists on this
  // machine, so the suite stays runnable (skipping those tests) elsewhere.
  const kiloDir = path.join(os.homedir(), '.config', 'kilo');
  if (fs.existsSync(kiloDir)) {
    flags.push(`--allow-fs-read=${path.join(kiloDir, '*')}`);
  }
}

const scriptPath = path.join(ROOT, TARGETS[target].script);
const result = spawnSync(process.execPath, [...flags, scriptPath, ...args], {
  stdio: 'inherit',
  env: process.env
});

if (result.error) {
  console.error(`error: failed to start contained process: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status === null || result.status === undefined ? 1 : result.status);
