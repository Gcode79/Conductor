'use strict';

// Conductor-only live run (ECC-absent ablation).
//
// Why: ECC assets are in Kilo's line of sight by directory convention (the
// shared ~/.config/kilo and ~/.kilo scan roots), so "not selecting ECC" in
// the operator's real config is not an ablation. This runner instead
// provisions an ISOLATED Kilo home (gitignored generated state) containing
// only Conductor wiring — no ECC agents, skills, hooks, plugins, or
// instructions — and redirects every home variable (USERPROFILE/HOME/
// XDG_*) there via the standard transport, so Kilo's default discovery
// roots point only at Conductor assets. The same mechanism carried the
// --real-kilo benchmark rehearsal (52/52) on the operator machine.
//
// Evidence is harness-verified, not self-reported: the script scans the
// provisioned home for any ECC trace before dispatch (fail closed), scans
// the raw event stream after, hashes the produced workspace files against
// the pinned references, re-runs the test suite itself, and reports the
// observed subagent dispatch order from the event stream.
//
// Usage (operator machine, live model — explicit route only):
//   node scripts/iso/conductor-only-run.js --model <provider/model> \
//     [--provider-config <file.json>] [--import-provider-from <kilo.jsonc>] \
//     [--copy-auth-from <configDir>] \
//     [--tier free|local|paid] [--max-cost <n>] [--timeout-ms <n>]
//
// Provider auth: isolated spawns inherit no credential env vars (transport
// allowlist). Supply auth inside the home: either --provider-config a JSON
// fragment {"provider": {...}} (merged into kilo.jsonc; keep the file
// outside the repo), or --import-provider-from <kilo.jsonc> to extract
// just your model's provider object from an existing config (the fragment
// lands in the gitignored isolated home; its contents are never printed),
// or --copy-auth-from <dir> to copy an existing auth.json into the
// isolated home. Paid tier
// requires --tier paid plus a positive --max-cost; there is no implicit
// route or fallback.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../..');
const DEFAULT_HOME = path.join(ROOT, 'sandbox/generated/conductor-only-home');
const DEFAULT_WORKSPACE = path.join(ROOT, 'sandbox/generated/conductor-only-workspace');

const MEDIAN3_JS = `'use strict';

function median3(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

module.exports = { median3 };
`;

const MEDIAN3_TEST = `'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { median3 } = require('./median3.js');

test('odd count', () => assert.equal(median3([3, 1, 2]), 2));
test('even count', () => assert.equal(median3([4, 1, 3, 2]), 2.5));
test('single', () => assert.equal(median3([7]), 7));
test('pair', () => assert.equal(median3([10, 2]), 6));
test('negatives and zero', () => assert.equal(median3([-5, 5, 0]), 0));
test('empty is NaN', () => assert.ok(Number.isNaN(median3([]))));
`;

// Pinned references for the exact byte contents above (LF form).
const EXPECTED_SHA256 = Object.freeze({
  'median3.js': 'fb072b784a332d0b591aab5c8e27c3d5f853b2e03e2d8af59a304a376c35228a',
  'median3.test.js': '606d32b8685a9795d011a552e01abf3ab02b516ed8d0a9e8e6c96f085eaa97cf'
});

function buildTaskPrompt() {
  return [
    'Act as Conductor and run this as a full workflow. Launch your subagents SEQUENTIALLY — builder first, wait for it to finish, then verifier, then reviewer. Do not launch them in parallel.',
    '',
    'Step 1 — Have conductor-builder FIRST load the skill named conductor-capability-implementation, then create these two files with EXACTLY this content, byte for byte:',
    '',
    'File `median3.js`:',
    MEDIAN3_JS,
    'File `median3.test.js`:',
    MEDIAN3_TEST,
    'Step 2 — Have conductor-verifier FIRST load the skill named conductor-capability-verification, then:',
    '- run: node --test median3.test.js',
    "- run this negative control exactly: node -e \"const assert=require('node:assert/strict'); const {median3}=require('./median3.js'); assert.equal(median3([1,2,100]), 999);\" and record its exit code and the AssertionError lines.",
    '- compute cases by running node -e over inputs [[3,1,2],[4,1,3,2],[7],[10,2],[-5,5,0],[]] mapping each to [input, median3(input)], JSON-encoded.',
    '- compute SHA-256 of both files (Get-FileHash -Algorithm SHA256).',
    '',
    'Step 3 — Have conductor-reviewer load conductor-capability-verification, check the quotes in Step 4 against the loaded skills character-for-character, confirm the negative control was actually caught (non-zero exit), confirm hashes/tests, and give the verdict.',
    '',
    'Your final message must end with exactly this block (fill real values; if a skill did not actually load, write NONE_LOADED — never invent a quote):',
    '',
    '===CONDUCTOR-TEST-RESULT-2===',
    'dispatch_order: <roles in actual execution order>',
    'node: <node --version output>',
    'median3.js sha256: <hash>',
    'median3.test.js sha256: <hash>',
    'tests: <pass/fail counts from node --test>',
    'cases: <JSON from step 2>',
    'negative_control: exit=<code> :: <the AssertionError headline and mismatch line>',
    'playbook_quote_implementation: <character-for-character copy of best-practices bullet #2 from the loaded implementation skill>',
    'playbook_quote_verification: <character-for-character copy of best-practices bullet #3 from the loaded verification skill>',
    'methodology: <one line: what the verifier checked, how, and what was not covered>',
    'skills_loaded: implementation=<exact skill name or NONE_LOADED> verification=<exact skill name or NONE_LOADED>',
    'REVIEW: <ACCEPT or REJECT + reason>',
    '===END==='
  ].join('\n');
}

// ECC traces in file CONTENT: word-ish occurrences (path segments, names),
// not raw substrings, so random token/key material cannot false-positive.
// File NAMES are checked with the plain substring rule.
const ECC_CONTENT_RE = /(?:^|[^a-z0-9])ecc(?:[^a-z0-9]|$)|ecc[-_]/i;

function scanForEcc(rootDir) {
  const hits = [];
  const walk = (dir) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      const rel = path.relative(rootDir, full);
      if (/ecc/i.test(rel)) hits.push({ path: rel, where: 'name' });
      if (e.isDirectory()) { walk(full); continue; }
      // auth.json carries credential material: name-check only, never scan
      // or print its content.
      if (e.name === 'auth.json') continue;
      if (!/\.(jsonc?|md|txt|ya?ml|toml)$/i.test(e.name)) continue;
      let text = '';
      try { text = fs.readFileSync(full, 'utf8'); } catch { continue; }
      if (ECC_CONTENT_RE.test(text)) hits.push({ path: rel, where: 'content' });
    }
  };
  walk(rootDir);
  return hits;
}

function sha256Hex(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function sha256LfNormalized(bytes) {
  const text = Buffer.isBuffer(bytes) ? bytes.toString('utf8') : String(bytes);
  return sha256Hex(text.replace(/\r\n/g, '\n'));
}

// Provision the isolated, ECC-free Kilo home: fresh config dirs, explicit
// model (+ optional provider fragment), optional auth.json copy, then the
// standard Conductor wiring (16 files per dir). Fails closed if any ECC
// trace survives provisioning.
function provisionConductorOnlyHome({ home = DEFAULT_HOME, model, providerConfig = null, copyAuthFrom = null } = {}) {
  if (!model || !String(model).includes('/')) {
    throw new Error('provisionConductorOnlyHome: --model <provider/model> is required (no implicit route)');
  }
  const resolvedHome = path.resolve(home);
  const parsed = path.parse(resolvedHome);
  if (resolvedHome === parsed.root || resolvedHome === ROOT || resolvedHome === require('node:os').homedir()) {
    throw new Error(`provisionConductorOnlyHome: refusing to use "${resolvedHome}" as a scratch home`);
  }
  let provider = null;
  if (providerConfig) {
    provider = providerConfig.provider && typeof providerConfig.provider === 'object'
      ? providerConfig.provider
      : providerConfig;
    if (!provider || typeof provider !== 'object' || Array.isArray(provider)) {
      throw new Error('provisionConductorOnlyHome: provider config must be a JSON object ({"provider": {...}} or a provider map)');
    }
  }
  const { applyWiring } = require('../wire-kilo');

  fs.rmSync(resolvedHome, { recursive: true, force: true });
  const dirs = [path.join(resolvedHome, '.config', 'kilo'), path.join(resolvedHome, '.kilo')];
  const baseConfig = { model, ...(provider ? { provider } : {}) };
  let authCopied = false;
  for (const dir of dirs) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'kilo.jsonc'), JSON.stringify(baseConfig, null, 2) + '\n');
  }
  if (copyAuthFrom) {
    const candidates = [
      path.join(copyAuthFrom, 'auth.json'),
      path.join(copyAuthFrom, '.config', 'kilo', 'auth.json'),
      path.join(copyAuthFrom, '.kilo', 'auth.json')
    ];
    const src = candidates.find((c) => fs.existsSync(c));
    if (src) {
      for (const dir of dirs) fs.copyFileSync(src, path.join(dir, 'auth.json'));
      authCopied = true;
    }
  }
  for (const dir of dirs) applyWiring({ configDir: dir, apply: true });

  const eccHits = scanForEcc(resolvedHome);
  if (eccHits.length > 0) {
    throw new Error(`provisionConductorOnlyHome: ECC trace survived provisioning (refusing to dispatch): ${JSON.stringify(eccHits)}`);
  }
  return { home: resolvedHome, dirs, authCopied, eccHits };
}

// Extract one provider object (the model's prefix) from a parsed Kilo
// config. Returns a {"provider": {<id>: fragment}} config object. Errors
// name only provider IDS, never config contents (fragments may carry keys).
function extractProviderConfig(configJson, model) {
  const providerId = String(model || '').split('/')[0];
  const providers = (configJson && configJson.provider) || {};
  const fragment = providers[providerId];
  if (!fragment || typeof fragment !== 'object') {
    throw new Error(`provider "${providerId}" not found in imported config (available providers: ${Object.keys(providers).join(', ') || 'none'})`);
  }
  return { provider: { [providerId]: fragment } };
}

function parseArgs(argv = []) {
  const out = { model: null, providerConfigPath: null, importProviderFrom: null, copyAuthFrom: null, home: DEFAULT_HOME, workspace: DEFAULT_WORKSPACE, tier: 'free', maxCost: null, timeoutMs: 600000, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--model') out.model = argv[++i];
    else if (a === '--provider-config') out.providerConfigPath = argv[++i];
    else if (a === '--import-provider-from') out.importProviderFrom = argv[++i];
    else if (a === '--copy-auth-from') out.copyAuthFrom = argv[++i];
    else if (a === '--home') out.home = argv[++i];
    else if (a === '--workspace') out.workspace = argv[++i];
    else if (a === '--tier') out.tier = argv[++i];
    else if (a === '--max-cost') out.maxCost = Number(argv[++i]);
    else if (a === '--timeout-ms') out.timeoutMs = Number(argv[++i]);
    else if (a === '-h' || a === '--help') out.help = true;
    else throw new Error(`unknown argument "${a}"`);
  }
  return out;
}

async function main(argv = process.argv.slice(2)) {
  let args;
  try { args = parseArgs(argv); } catch (e) {
    console.error(JSON.stringify({ ok: false, error: e.message }));
    return 2;
  }
  if (args.help) {
    console.log('usage: node scripts/iso/conductor-only-run.js --model <provider/model> [--provider-config <file>] [--import-provider-from <kilo.jsonc>] [--copy-auth-from <dir>] [--tier free|paid|local] [--max-cost <n>] [--timeout-ms <n>]');
    return 0;
  }
  if (!args.model) {
    console.error(JSON.stringify({ ok: false, error: '--model <provider/model> is required — no implicit route (see header for auth options)' }));
    return 2;
  }
  if (!['free', 'paid', 'local'].includes(args.tier)) {
    console.error(JSON.stringify({ ok: false, error: `--tier must be free|paid|local, got "${args.tier}"` }));
    return 2;
  }
  if (args.tier === 'paid' && !(Number.isFinite(args.maxCost) && args.maxCost > 0)) {
    console.error(JSON.stringify({ ok: false, error: 'paid tier requires --max-cost <positive number> (spend cap; no silent fallback)' }));
    return 2;
  }

  let providerConfig = null;
  if (args.providerConfigPath && args.importProviderFrom) {
    console.error(JSON.stringify({ ok: false, error: 'pass only one provider source: --provider-config XOR --import-provider-from' }));
    return 2;
  }
  if (args.importProviderFrom) {
    try {
      const parsed = JSON.parse(fs.readFileSync(args.importProviderFrom, 'utf8').replace(/^\uFEFF/, ''));
      providerConfig = extractProviderConfig(parsed, args.model);
    } catch (e) {
      console.error(JSON.stringify({ ok: false, error: `provider import failed: ${e.message}` }));
      return 2;
    }
  }
  if (args.providerConfigPath) {
    try { providerConfig = JSON.parse(fs.readFileSync(args.providerConfigPath, 'utf8')); }
    catch (e) {
      console.error(JSON.stringify({ ok: false, error: `provider config unreadable: ${e.message}` }));
      return 2;
    }
  }

  let provisioned;
  try {
    provisioned = provisionConductorOnlyHome({ home: args.home, model: args.model, providerConfig, copyAuthFrom: args.copyAuthFrom });
  } catch (e) {
    console.error(JSON.stringify({ ok: false, stage: 'provision', error: e.message }));
    return 1;
  }

  const workspace = path.resolve(args.workspace);
  fs.mkdirSync(workspace, { recursive: true });
  for (const f of Object.keys(EXPECTED_SHA256)) fs.rmSync(path.join(workspace, f), { force: true });

  const { createKiloTransport } = require('./kilo-transport');
  const transport = createKiloTransport({ envHome: provisioned.home });
  const raw = await transport.run({
    model: args.model,
    agent: 'conductor',
    task: buildTaskPrompt(),
    workspace,
    timeoutMs: args.timeoutMs,
    tier: args.tier,
    maxCost: args.tier === 'paid' ? args.maxCost : undefined
  });

  const events = Array.isArray(raw.events) ? raw.events : [];
  const dispatchOrder = [];
  let finalText = '';
  for (const e of events) {
    if (e.type === 'tool_use' && e.part?.tool === 'task') {
      dispatchOrder.push(e.part?.state?.input?.subagent_type || e.part?.tool || 'task');
    }
    if (e.type === 'text' && typeof e.part?.text === 'string') finalText = e.part.text;
  }
  const eccInStream = ECC_CONTENT_RE.test(JSON.stringify(events));

  const files = {};
  let filesOk = true;
  for (const [name, expected] of Object.entries(EXPECTED_SHA256)) {
    const file = path.join(workspace, name);
    let entry = { exists: false, match: false };
    if (fs.existsSync(file)) {
      const bytes = fs.readFileSync(file);
      entry = { exists: true, bytes: bytes.length, sha256: sha256Hex(bytes), match: sha256Hex(bytes) === expected, normalizedMatch: sha256LfNormalized(bytes) === expected };
    }
    files[name] = entry;
    if (!entry.match && !entry.normalizedMatch) filesOk = false;
  }

  let tests = { pass: null, fail: null };
  const testRun = spawnSync(process.execPath, ['--test', 'median3.test.js'], { cwd: workspace, encoding: 'utf8', timeout: 120000 });
  const testOut = `${testRun.stdout || ''}\n${testRun.stderr || ''}`;
  const passM = testOut.match(/\bpass\s+(\d+)/);
  const failM = testOut.match(/\bfail\s+(\d+)/);
  if (passM) tests.pass = Number(passM[1]);
  if (failM) tests.fail = Number(failM[1]);

  const resultBlockPresent = finalText.includes('===CONDUCTOR-TEST-RESULT-2===');
  const quotesPresent = finalText.includes('Implement in the smallest verifiable increments')
    && finalText.includes('Attempt negative controls explicitly');

  const ok = raw.exitCode === 0 && !raw.killed && !eccInStream && filesOk
    && tests.pass === 6 && tests.fail === 0 && resultBlockPresent && quotesPresent;

  console.log(JSON.stringify({
    ok,
    stage: 'complete',
    isolation: { home: provisioned.home, eccHitsInHome: provisioned.eccHits, eccInEventStream: eccInStream, authCopied: provisioned.authCopied },
    run: { exitCode: raw.exitCode, killed: raw.killed || null, events: events.length, cost: raw.cost ?? null, costKnown: raw.costKnown ?? null },
    dispatchOrderObserved: dispatchOrder,
    files,
    tests,
    resultBlockPresent,
    quotesPresent,
    workspace
  }, null, 2));
  return ok ? 0 : 1;
}

if (require.main === module) {
  main().then((code) => { process.exitCode = code; }).catch((e) => {
    console.error(JSON.stringify({ ok: false, error: e.message }));
    process.exitCode = 1;
  });
}

module.exports = {
  MEDIAN3_JS,
  MEDIAN3_TEST,
  EXPECTED_SHA256,
  DEFAULT_HOME,
  DEFAULT_WORKSPACE,
  ECC_CONTENT_RE,
  buildTaskPrompt,
  scanForEcc,
  sha256Hex,
  sha256LfNormalized,
  provisionConductorOnlyHome,
  extractProviderConfig,
  parseArgs,
  main
};
