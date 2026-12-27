'use strict';

// Local, opt-in quality runner. No package installation, provider calls, hosted
// jobs, provisioning, or authorization changes. Canonical execution requires a
// disposable, externally network-isolated Windows checkout.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../..');
const BASELINE = 'accfce3fc8f0d714238d591a6cc2fca628b99b45';
const FROZEN = 'baseline/freeze/r10-successor-immutable.sha256';
const FROZEN_BLOB = 'b6badb627ff34348780e546a1f959f041166d7f2';
const FOCUSED = Object.freeze([
  'controller-issuer', 'deployment-composition', 'provisioning-transaction',
  'replay-store-hardening', 'kilo-plugin-preview', 'execution-contract-hardening',
  'professional-execution', 'handoff-contract', 'kilo-plugin-rehearsal', 'local-ci-quality',
  'engineering-authority-v2', 'protected-entrypoints', 'kilo-extension-inspection',
  'kilo-tool-catalog', 'kilo-catalog-witness', 'kilo-native-launch-plan', 'kilo-windows-sandbox', 'prepare-kilo-sandbox',
]);
const EXPECTED_SKIP = /^\s*ok \d+ - shim: stamps the trusted run id and refuses a caller-supplied mismatch # SKIP suite runs under --permission without --allow-net\s*$/m;

function refuse(code) {
  throw Object.assign(new Error(code), { code });
}

function parseMode(args) {
  if (args.length === 1 && args[0] === '--plan') return 'plan';
  if (args.length === 1 && args[0] === '--diagnostic') return 'diagnostic';
  if (args.length === 2 && args[0] === '--canonical' && args[1] === '--confirm-isolated') return 'canonical';
  refuse('CI_ARGUMENTS_REFUSED');
}

function canonicalPreflight(platform, version) {
  if (platform !== 'win32') refuse('CI_WINDOWS_REQUIRED');
  if (!/^\d+\.\d+\.\d+$/.test(version) || Number(version.split('.')[0]) < 26) {
    refuse('CI_NODE_VERSION_REQUIRED');
  }
}

function frozenPaths(bytes) {
  const result = new Set();
  for (const line of bytes.toString('utf8').split(/\r?\n/).filter(Boolean)) {
    const match = /^[a-f0-9]{64}  (.+)$/.exec(line);
    if (!match || /[\\:\x00]/.test(match[1]) ||
        match[1].split('/').some(part => !part || part === '.' || part === '..') ||
        result.has(match[1])) refuse('CI_FROZEN_MANIFEST_INVALID');
    result.add(match[1]);
  }
  if (!result.size) refuse('CI_FROZEN_MANIFEST_INVALID');
  return result;
}

function frozenChanges(bytes, paths, windows = false) {
  const normalized = value => windows ? value.toLowerCase() : value;
  const entries = new Set([...frozenPaths(bytes), FROZEN].map(normalized));
  return paths.filter(value => entries.has(normalized(value)));
}

function sanitizedEnv(source, root) {
  const env = {};
  const allow = new Set(['PATH', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'PATHEXT',
    'TEMP', 'TMP', 'TMPDIR', 'HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH',
    'LOCALAPPDATA', 'APPDATA']);
  for (const [key, value] of Object.entries(source)) {
    if (allow.has(key.toUpperCase()) && typeof value === 'string') env[key] = value;
  }
  return { ...env, CONDUCTOR_TEST_MODE: '1', CONDUCTOR_SKILL_ROOTS: path.join(root, 'skills'),
    GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' };
}

function validateIndexFlags(output) {
  const entries = output.split('\0').filter(Boolean);
  if (!entries.length || entries.some(entry => !entry.startsWith('H '))) {
    refuse('CI_INDEX_MASKED');
  }
}

function summarizeTap(output) {
  const result = {};
  for (const name of ['tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo']) {
    const matches = [...output.matchAll(new RegExp('^# ' + name + ' (\\d+)\\s*$', 'gm'))];
    if (matches.length !== 1) refuse('CI_TEST_SUMMARY_INVALID');
    result[name] = Number(matches[0][1]);
    if (!Number.isSafeInteger(result[name])) refuse('CI_TEST_SUMMARY_INVALID');
  }
  if (result.tests === 0 || result.tests !==
      result.pass + result.fail + result.cancelled + result.skipped + result.todo) {
    refuse('CI_TEST_SUMMARY_INVALID');
  }
  return result;
}

function requirePassingSummary(output, mode) {
  const result = summarizeTap(output);
  const canonical = mode === 'canonical';
  if (result.tests < (canonical ? 1543 : 168) || result.fail || result.todo || result.cancelled ||
      result.skipped !== (canonical ? 1 : 0) || (canonical && !EXPECTED_SKIP.test(output))) {
    refuse('CI_TEST_GATE_FAILED');
  }
  return result;
}

function command(executable, args, env, timeout = 120000) {
  return spawnSync(executable, args, { cwd: ROOT, env, encoding: 'utf8', timeout,
    windowsHide: true, maxBuffer: 16 * 1024 * 1024, shell: false });
}

function git(args, env) {
  const result = command('git', ['--no-pager', '-c', 'core.fsmonitor=false', ...args], env);
  if (result.error || result.status !== 0) refuse('CI_GIT_CHECK_FAILED');
  return result.stdout;
}

function verifyCheckout(env) {
  const root = fs.realpathSync(ROOT).toLowerCase();
  if (fs.realpathSync(git(['rev-parse', '--show-toplevel'], env).trim()).toLowerCase() !== root) {
    refuse('CI_REPOSITORY_ROOT_MISMATCH');
  }
  if (git(['rev-parse', '--verify', BASELINE + '^{commit}'], env).trim() !== BASELINE) {
    refuse('CI_BASELINE_UNAVAILABLE');
  }
  validateIndexFlags(git(['ls-files', '-v', '-z'], env));
  if (git(['status', '--porcelain=v1', '--untracked-files=normal'], env).length) {
    refuse('CI_CHECKOUT_NOT_CLEAN');
  }
  if (git(['rev-parse', BASELINE + ':' + FROZEN], env).trim() !== FROZEN_BLOB ||
      git(['hash-object', '--no-filters', '--', FROZEN], env).trim() !== FROZEN_BLOB) {
    refuse('CI_FROZEN_MANIFEST_CHANGED');
  }
  const changed = git(['diff', '--no-ext-diff', '--no-textconv', '--no-renames',
    '--name-only', '-z', BASELINE, 'HEAD', '--'], env).split('\0').filter(Boolean);
  if (frozenChanges(fs.readFileSync(path.join(ROOT, FROZEN)), changed, true).length) {
    refuse('CI_FROZEN_PATH_CHANGED');
  }
  git(['diff', '--no-ext-diff', '--no-textconv', '--check', BASELINE, 'HEAD', '--'], env);
  for (const file of changed.filter(file => /\.(?:[cm]?js)$/.test(file))) {
    const full = path.join(ROOT, file);
    if (!fs.existsSync(full)) continue; // removed file
    const result = command(process.execPath, ['--check', full], env);
    if (result.error || result.status !== 0) refuse('CI_JS_SYNTAX_FAILED');
  }
  return { head: git(['rev-parse', 'HEAD'], env).trim(), changedPaths: changed.length };
}

function run(args) {
  const mode = parseMode(args);
  if (mode === 'plan') {
    console.log(JSON.stringify({ code: 'CI_PLAN', baseline: BASELINE,
      diagnostic: { command: 'node scripts/ci/local-quality.js --diagnostic', suites: FOCUSED,
        qualification: false },
      canonical: { command: 'node scripts/ci/local-quality.js --canonical --confirm-isolated',
        requires: ['Windows', 'Node >= 26', 'clean disposable checkout', 'local baseline commit',
          'operator-established network isolation', 'existing Kilo config read scope'],
        expectedSkip: 1, qualification: false },
      hostedRunner: false, providerDispatch: false }, null, 2));
    return;
  }
  const env = sanitizedEnv(process.env, ROOT);
  const canonical = mode === 'canonical';
  let identity = null;
  if (canonical) {
    canonicalPreflight(process.platform, process.versions.node);
    if (!env.USERPROFILE) refuse('CI_KILO_READ_SCOPE_UNAVAILABLE');
    // Preserve the canonical suite's normal skill discovery. The repo-only
    // skill root is an explicit diagnostic fixture, not canonical evidence.
    delete env.CONDUCTOR_SKILL_ROOTS;
    identity = verifyCheckout(env);
  }
  const permissions = ['--permission', '--test-reporter=tap', '--allow-fs-read=' + ROOT];
  if (canonical) {
    permissions.push('--allow-child-process',
      '--allow-fs-read=' + path.join(env.USERPROFILE, '.config', 'kilo', '*'),
      '--allow-fs-write=' + ROOT);
  } else {
    permissions.push('--allow-fs-write=' + path.join(ROOT, 'evidence'),
      '--allow-fs-write=' + path.join(ROOT, 'test', 'fixtures'));
  }
  const testArgs = canonical ? [path.join(ROOT, 'scripts', 'run-tests.js')] :
    ['-e', 'for(const name of ' + JSON.stringify(FOCUSED) +
      ')require("./test/"+name+".test.js")'];
  const result = command(process.execPath, [...permissions, ...testArgs], env, 300000);
  if (result.error || result.signal) refuse('CI_TEST_PROCESS_INTERRUPTED');
  const counts = summarizeTap(result.stdout);
  console.log(JSON.stringify({ code: 'CI_TEST_RESULTS', mode, counts, childExit: result.status,
    repository: identity ?? 'NOT_EVALUATED', operationalQualification: false }));
  if (result.status !== 0) refuse('CI_TEST_GATE_FAILED');
  requirePassingSummary(result.stdout, mode);
  if (canonical) {
    if (git(['rev-parse', 'HEAD'], env).trim() !== identity.head ||
        git(['status', '--porcelain=v1', '--untracked-files=no'], env).length) {
      refuse('CI_TRACKED_CHECKOUT_CHANGED');
    }
  }
  console.log(JSON.stringify({ code: canonical ? 'CI_CANONICAL_PASS' : 'CI_DIAGNOSTIC_PASS',
    independentAcceptance: false, operationalQualification: false }));
}

if (require.main === module) {
  try { run(process.argv.slice(2)); }
  catch (error) {
    console.error(JSON.stringify({ code: error.code ?? 'CI_INTERNAL_ERROR', passed: false }));
    process.exitCode = 1;
  }
}

module.exports = { parseMode, canonicalPreflight, frozenPaths, frozenChanges, sanitizedEnv,
  summarizeTap, requirePassingSummary, validateIndexFlags, BASELINE };
