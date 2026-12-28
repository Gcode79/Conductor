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
//   node scripts/run-contained.js --diagnose   (platform/containment probe)
//
// Extra arguments after the target are passed through to the target script
// (a leading `--` separator, as used by `npm run cli -- ...`, is stripped).
//
// Windows note (2026-12-28, resolved): the instant contained-child death on
// win32 was NOT a permission-model failure. --diagnose evidence from
// windows-latest Node 26.15.1 shows every grant spelling passes startup,
// nested read, and real file entrypoint; the contained full suite then died
// at LOAD time because test modules probed ~/.config/kilo/kilo.jsonc with an
// unguarded existsSync, which throws ERR_ACCESS_DENIED under --permission on
// win32 (extended-path resource form) instead of returning false. Those
// probes are now denial-safe (safeExists), and the contained suite passes on
// windows-latest (695 tests, 0 fail). Contained mode therefore runs on every
// platform; CONDUCTOR_REQUIRE_CONTAINMENT is accepted as a no-op for
// backward compatibility.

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
  console.error('       node scripts/run-contained.js --diagnose');
}

// Pure launch decision (unit-tested with injected platform): contained mode
// on every platform. (The win32 direct fallback was retired 2026-12-28 once
// --diagnose evidence showed the permission model itself was healthy and the
// load-time test probes were the failure - see header.)
function containedLaunchPlan({ platform, target, requireContainment = false, nodeMajor }) {
  if (!target || !TARGETS[target]) return { mode: 'error', reason: 'unknown-target' };
  if (!Number.isInteger(nodeMajor) || nodeMajor < 26) return { mode: 'error', reason: 'node>=26-required' };
  const script = TARGETS[target].script;
  const allowChildProcess = TARGETS[target].allowChildProcess;
  void platform; void requireContainment; // contained on win32 too (see header)
  return { mode: 'contained', script, allowChildProcess };
}

// Native separators: Node's permission matching on Windows does not match
// forward-slash globs against backslash-resolved paths (the contained child
// then dies instantly with ERR_ACCESS_DENIED), observed in CI 2026-12-28.
function containedFlags(target) {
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
  return flags;
}

// Platform evidence for the win32 contained-launch failure: prints the host
// facts and runs two minimal contained probes (startup, nested read) whose
// exit codes/stderr identify where the permission model breaks.
function runDiagnose() {
  const rootGlob = ROOT + path.sep + '*';
  const rootFwdGlob = ROOT.replace(/\\/g, '/') + '/*';
  const lines = [];
  lines.push(`platform=${process.platform} arch=${process.arch} node=${process.version}`);
  lines.push(`cwd=${process.cwd()}`);
  lines.push(`root=${ROOT}`);
  lines.push(`rootGlob=${rootGlob}`);
  lines.push(`rootFwdGlob=${rootFwdGlob}`);
  lines.push(`CONDUCTOR_REQUIRE_CONTAINMENT=${process.env.CONDUCTOR_REQUIRE_CONTAINMENT || '(unset)'}`);
  const probe = (label, args) => {
    const r = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 15000 });
    const errText = (r.stderr || '').trim().replace(/\s+/g, ' ').slice(0, 600);
    const outText = (r.stdout || '').trim().replace(/\s+/g, ' ').slice(0, 200);
    lines.push(`${label}: exit=${r.status} stdout=${outText}${r.error ? ` error=${r.error.message}` : ''}${errText ? ` stderr=${errText}` : ''}`);
  };
  const grants = (read, write) => ['--permission', `--allow-fs-read=${read}`, `--allow-fs-write=${write}`];
  const nested = path.join(ROOT, 'package.json');
  const readCode = `console.log(require('fs').readFileSync(${JSON.stringify(nested)}).length)`;
  // Grant-form matrix: separates startup failure from nested-read failure
  // and records which grant spelling (native wildcard, bare directory,
  // forward-slash wildcard, or unrestricted) the host permission model
  // honors. On windows-latest Node 26.15.1 (2026-12-28) every spelling
  // passed; see the header for the actual load-time root cause.
  probe('probe-startup', [...grants(rootGlob, rootGlob), '-e', "console.log('contained-probe-ok')"]);
  probe('probe-nested-read', [...grants(rootGlob, rootGlob), '-e', readCode]);
  probe('probe-startup-rootdir', [...grants(ROOT, ROOT), '-e', "console.log('contained-probe-ok')"]);
  probe('probe-nested-read-rootdir', [...grants(ROOT, ROOT), '-e', readCode]);
  probe('probe-startup-fwdglob', [...grants(rootFwdGlob, rootFwdGlob), '-e', "console.log('contained-probe-ok')"]);
  probe('probe-nested-read-fwdglob', [...grants(rootFwdGlob, rootFwdGlob), '-e', readCode]);
  probe('probe-startup-starall', [...grants('*', '*'), '-e', "console.log('contained-probe-ok')"]);
  // The test target additionally passes --allow-child-process; probe that
  // flag separately (startup and entrypoint) since it is the one flag the
  // production contained test launch adds beyond the grants above.
  probe('probe-startup-childflag', [...grants(rootGlob, rootGlob), '--allow-child-process', '-e', "console.log('contained-probe-ok')"]);
  // Real entrypoint shape: a contained file script under the production flags.
  const entry = path.join(ROOT, TARGETS.containment.script);
  probe('probe-entrypoint-file', [...grants(rootGlob, rootGlob), entry]);
  probe('probe-entrypoint-childflag', [...grants(rootGlob, rootGlob), '--allow-child-process', entry]);
  console.log(lines.join('\n'));
  return 0;
}

function main(argv) {
  if (argv.includes('--diagnose')) return runDiagnose();

  const [target, ...rest] = argv;
  const args = rest[0] === '--' ? rest.slice(1) : rest;

  if (!target || !TARGETS[target]) {
    usage();
    return 2;
  }

  const major = Number((process.version.match(/^v(\d+)/) || [])[1]);
  const plan = containedLaunchPlan({
    platform: process.platform,
    target,
    requireContainment: process.env.CONDUCTOR_REQUIRE_CONTAINMENT === '1',
    nodeMajor: major
  });
  if (plan.mode === 'error') {
    console.error(
      `error: Conductor requires Node.js >= 26 (found ${process.version}).\n` +
      'Install Node 26 LTS from https://nodejs.org/ and re-run. The permission-model\n' +
      'semantics and APIs used here are not reliable on older versions.'
    );
    return 1;
  }

  const scriptPath = path.join(ROOT, plan.script);
  const result = spawnSync(process.execPath, [...containedFlags(target), scriptPath, ...args], { stdio: 'inherit', env: process.env });

  if (result.error) {
    console.error(`error: failed to start contained process: ${result.error.message}`);
    return 1;
  }
  return result.status === null || result.status === undefined ? 1 : result.status;
}

if (require.main === module) {
  process.exit(main(process.argv.slice(2)));
}

module.exports = { containedLaunchPlan, TARGETS };
