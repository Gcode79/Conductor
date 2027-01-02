'use strict';

// Conductor-only live run + ECC comparison mode (ablation arms).
//
// Why: ECC assets are in Kilo's line of sight by directory convention (the
// shared ~/.config/kilo and ~/.kilo scan roots), so "not selecting ECC" in
// the operator's real config is not an ablation. This runner can place
// Kilo in three arms, all through the real kilo.exe with harness-verified
// evidence (pinned file hashes, harness re-run of the test suite, observed
// dispatch order from the event stream, cost accounting):
//
//   --arm conductor-only  ISOLATED home with only Conductor wiring.
//                         ECC-absent by construction; any ECC trace in the
//                         home fails closed before dispatch, and the raw
//                         event stream is scanned after the run.
//   --arm ecc-only        ISOLATED home reproducing ECC's real activation:
//                         ECC asset dirs copied from --ecc-from AND/OR its
//                         config entries injected (--ecc-skills-dir adds
//                         skills.paths entries; --ecc-instructions adds
//                         instructions entries — how ECC actually wires
//                         into Kilo on the operator machine). Conductor
//                         assets excluded; no Conductor wiring. Requires
//                         --agent <primary agent name>.
//   --arm combined        The operator's REAL home (no env redirection):
//                         ECC and Conductor both in line of sight, agent
//                         conductor. This is the pre-ablation status quo.
//
// Every run appends one JSON line to the comparison ledger
// (sandbox/generated/conductor-comparison-results.jsonl, gitignored):
// label/arm/task/model/ok/duration/events/cost/dispatch order/file and
// test verdicts. `--summarize` prints the grouped table. "Better than
// ECC" is then a measurement across arms x tasks x models, not a claim.
//
// Usage (operator machine, live model — explicit route only):
//   node scripts/iso/conductor-only-run.js --arm conductor-only \
//     --model <provider/model> [--import-provider-from <kilo.jsonc>] \
//     [--copy-auth-from <configDir>] [--task median3|slugify] \
//     [--label <name>] [--tier free|paid|local] [--max-cost <n>]
//   node scripts/iso/conductor-only-run.js --arm ecc-only --agent <name> \
//     [--ecc-from <configDir>] [--ecc-skills-dir <dir>] \
//     [--ecc-instructions <file>] --model <provider/model> ...
//   node scripts/iso/conductor-only-run.js --arm combined --model <provider/model> ...
//   node scripts/iso/conductor-only-run.js --summarize [results.jsonl]
//
// Provider auth: isolated spawns inherit no credential env vars (transport
// allowlist). Supply auth inside the home: either --provider-config a JSON
// fragment {"provider": {...}} (merged into kilo.jsonc; keep the file
// outside the repo), or --import-provider-from <kilo.jsonc> to extract
// just your model's provider object from an existing config (the fragment
// lands in the gitignored isolated home; its contents are never printed),
// or --copy-auth-from <dir> to copy an existing auth.json into the
// isolated home. Paid tier requires --tier paid plus a positive
// --max-cost; there is no implicit route or fallback.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../..');
const DEFAULT_HOME = path.join(ROOT, 'sandbox/generated/conductor-only-home');
const DEFAULT_WORKSPACE = path.join(ROOT, 'sandbox/generated/conductor-only-workspace');
const DEFAULT_RESULTS = path.join(ROOT, 'sandbox/generated/conductor-comparison-results.jsonl');
const ARMS = Object.freeze(['conductor-only', 'ecc-only', 'combined']);
// Protocol 5 follows live protocol-4 slugify results: (a) the checker now
// unfolds literal \n/\t/\r escapes before matching (combined p4 pasted the
// diff escaped and was misclassified), and (b) the task prompt states each
// file's expected byte count + SHA-256 (derived from the exact content
// given) with a verify-and-rewrite instruction — the final newline is
// invisible in a code fence, and the isolated conductor builder omitted it
// three runs running despite the explicit instruction. Protocol 4 made the
// final-newline/verbatim-diff requirements explicit after protocol-3
// failures; protocol 3 recognized Node's actual numeric/string-diff output
// after protocol 2's numeric-style snippet misclassified valid evidence.
// Entries written before the protocolVersion field existed summarize as
// "legacy" and are never averaged into later cohorts.
const PROTOCOL_VERSION = 5;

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

const SLUGIFY_JS = `'use strict';

function slugify(text) {
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

module.exports = { slugify };
`;

const SLUGIFY_TEST = `'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { slugify } = require('./slugify.js');

test('basic', () => assert.equal(slugify('Hello World'), 'hello-world'));
test('spaces', () => assert.equal(slugify('  Multiple   Spaces  '), 'multiple-spaces'));
test('punctuation', () => assert.equal(slugify('Node.js 26 -- Rocks!'), 'node-js-26-rocks'));
test('empty', () => assert.equal(slugify(''), ''));
`;

function sha256Hex(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function sha256LfNormalized(bytes) {
  const text = Buffer.isBuffer(bytes) ? bytes.toString('utf8') : String(bytes);
  return sha256Hex(text.replace(/\r\n/g, '\n'));
}

// Task registry: exact file contents (the prompt embeds them byte-for-byte),
// pinned SHA-256 references (LF form), harness test expectations, the live
// negative-control command, and the cases input set.
const TASKS = Object.freeze({
  median3: Object.freeze({
    files: Object.freeze({ 'median3.js': MEDIAN3_JS, 'median3.test.js': MEDIAN3_TEST }),
    expectedSha256: Object.freeze({
      'median3.js': 'fb072b784a332d0b591aab5c8e27c3d5f853b2e03e2d8af59a304a376c35228a',
      'median3.test.js': '606d32b8685a9795d011a552e01abf3ab02b516ed8d0a9e8e6c96f085eaa97cf'
    }),
    testFile: 'median3.test.js',
    expectedPass: 6,
    fnName: 'median3',
    casesExpr: "const inputs=[[3,1,2],[4,1,3,2],[7],[10,2],[-5,5,0],[]]",
    negativeControl: "node -e \"const assert=require('node:assert/strict'); const {median3}=require('./median3.js'); assert.equal(median3([1,2,100]), 999);\"",
    negativeEvidence: Object.freeze(['2 !== 999']),
    marker: '===CONDUCTOR-TEST-RESULT-2==='
  }),
  slugify: Object.freeze({
    files: Object.freeze({ 'slugify.js': SLUGIFY_JS, 'slugify.test.js': SLUGIFY_TEST }),
    expectedSha256: Object.freeze({
      'slugify.js': '14e72c4d1bbb0834e04e1ca19b5846b594b08e71e5e5732c0b106b9d079cb389',
      'slugify.test.js': '97f68d2b143e0571823e4c4a439b56e03668276f0f50533de2e24f9506dac982'
    }),
    testFile: 'slugify.test.js',
    expectedPass: 4,
    fnName: 'slugify',
    casesExpr: "const inputs=['Hello World','  Multiple   Spaces  ','Node.js 26 -- Rocks!','']",
    negativeControl: "node -e \"const assert=require('node:assert/strict'); const {slugify}=require('./slugify.js'); assert.equal(slugify('Hello World'), 'wrong');\"",
    negativeEvidence: Object.freeze([
      "+ actual - expected + 'hello-world' - 'wrong'",
      "+ 'hello-world' - 'wrong'"
    ]),
    marker: '===CONDUCTOR-TEST-RESULT==='
  })
});

// Back-compat aliases (median3 was the original single-task runner).
const EXPECTED_SHA256 = TASKS.median3.expectedSha256;

// Shared prompt segments: buildTaskPrompt and the Phase 4c resume
// prompt use identical verification/review/final-block language so the
// evidence contract is unchanged; only the opening and builder step
// differ. Step labels are parameterized (full run: verifier Step 2,
// reviewer Step 3 referencing the Step 4 final block; resume shifts
// down one because the builder step is skipped).
function verificationLines(t, conductor, step = 'Step 2') {
  return [
    conductor
      ? `${step} — Have conductor-verifier FIRST load the skill named conductor-capability-verification, then:`
      : `${step} — Verify, then:`,
    `- run: node --test ${t.testFile}`,
    `- run this negative control exactly: ${t.negativeControl} and paste its exit code and the AssertionError mismatch/diff lines VERBATIM into the final block (no paraphrase, no ellipsis).`,
    `- compute cases by running node -e over ${t.casesExpr} mapping each input to [input, ${t.fnName}(input)], JSON-encoded.`,
    '- compute SHA-256 of both files (Get-FileHash -Algorithm SHA256).',
  ];
}

function reviewLine(t, conductor, step = 'Step 3', finalStep = 'Step 4') {
  return conductor
    ? `${step} — Have conductor-reviewer load conductor-capability-verification, check the quotes in ${finalStep} against the loaded skills character-for-character, confirm the negative control was actually caught (non-zero exit), confirm hashes/tests, and give the verdict.`
    : `${step} — Review the evidence above: confirm the negative control was actually caught (non-zero exit), confirm hashes/tests, and give the verdict.`;
}

function finalBlockLines(t, conductor) {
  return [
    'Your final message must end with exactly this block (fill real values; if a skill did not actually load, write NONE_LOADED — never invent a quote):',
    '',
    t.marker,
    'dispatch_order: <roles in actual execution order>',
    'node: <node --version output>',
    ...Object.keys(t.files).map((name) => `${name} sha256: <hash>`),
    'tests: <pass/fail counts from node --test>',
    'cases: <JSON from step 2>',
    'negative_control: exit=<code> :: <the AssertionError headline and mismatch line>',
    ...(conductor ? [
      'playbook_quote_implementation: <character-for-character copy of best-practices bullet #2 from the loaded implementation skill>',
      'playbook_quote_verification: <character-for-character copy of best-practices bullet #3 from the loaded verification skill>'
    ] : []),
    'methodology: <one line: what the verifier checked, how, and what was not covered>',
    ...(conductor ? ['skills_loaded: implementation=<exact skill name or NONE_LOADED> verification=<exact skill name or NONE_LOADED>'] : []),
    'REVIEW: <ACCEPT or REJECT + reason>',
    '===END==='
  ];
}

function buildTaskPrompt(taskId = 'median3', audience = 'conductor') {
  const t = TASKS[taskId];
  if (!t) throw new Error(`buildTaskPrompt: unknown task "${taskId}" (known: ${Object.keys(TASKS).join(', ')})`);
  const conductor = audience === 'conductor';
  const fileBlocks = Object.entries(t.files).map(([name, content]) => `File \`${name}\`:\n${content}`);
  const expectedLines = Object.entries(t.files).map(([name, content]) => `- ${name}: ${Buffer.byteLength(content, 'utf8')} bytes, sha256 ${sha256Hex(content)}`);
  const lines = [
    'Act as Conductor and run this as a full workflow. Launch your subagents SEQUENTIALLY — builder first, wait for it to finish, then verifier, then reviewer. Do not launch them in parallel.',
    '',
    conductor
      ? 'Step 1 — Have conductor-builder FIRST load the skill named conductor-capability-implementation, then create these two files with EXACTLY this content, byte for byte, including the final newline at end of each file (do not add or omit trailing whitespace):'
      : 'Step 1 — Create these two files with EXACTLY this content, byte for byte, including the final newline at end of each file (do not add or omit trailing whitespace):',
    '',
    'Verify each file after writing against these expected values; if a SHA-256 differs, rewrite that file until it matches (a missing final newline changes the hash):',
    ...expectedLines,
    '',
    ...fileBlocks,
    ...verificationLines(t, conductor),
    '',
    reviewLine(t, conductor),
    '',
    ...finalBlockLines(t, conductor)
  ];
  return lines.join('\n');
}

// Phase 4c resume prompt: verification-only re-entry. The pinned
// files already exist in the workspace (the runner restored them
// byte-exact before dispatch); the builder step is skipped so a
// fresh credential window needs only verifier+reviewer dispatches.
// Verification/review/final-block language is identical to
// buildTaskPrompt — same evidence contract, no gate weakened. The
// implementation skill is loaded for quoting only: the final block's
// playbook_quote_implementation field must stay truthful without an
// implementation dispatch.
function buildResumePrompt(taskId = 'median3', audience = 'conductor') {
  const t = TASKS[taskId];
  if (!t) throw new Error(`buildResumePrompt: unknown task "${taskId}" (known: ${Object.keys(TASKS).join(', ')})`);
  const conductor = audience === 'conductor';
  const expectedLines = Object.entries(t.files).map(([name, content]) => `- ${name}: ${Buffer.byteLength(content, 'utf8')} bytes, sha256 ${sha256Hex(content)}`);
  const lines = [
    conductor
      ? 'Act as Conductor and run this as a VERIFICATION-ONLY workflow (resume). The implementation files already exist in this workspace, byte-for-byte pinned, and MUST NOT be rewritten or modified. Do NOT dispatch a builder. Launch your subagents SEQUENTIALLY — verifier first, wait for it to finish, then reviewer. Do not launch them in parallel.'
      : 'Run this as a VERIFICATION-ONLY workflow (resume). The implementation files already exist in this workspace, byte-for-byte pinned, and MUST NOT be rewritten or modified. Verify them (below), then review.',
    '',
    'The following files already exist in this workspace and are hash-pinned; treat them as read-only inputs. If a SHA-256 differs from the pinned value, report REJECT with the mismatch — never rewrite a file in this run:',
    '',
    ...expectedLines,
    '',
    ...verificationLines(t, conductor, 'Step 1'),
    ...(conductor ? ['- also load the skill named conductor-capability-implementation solely so its best-practices bullet #2 can be quoted in the final block (loading is not implementation; do not create or modify any file).'] : []),
    '',
    reviewLine(t, conductor, 'Step 2', 'Step 3'),
    '',
    ...finalBlockLines(t, conductor)
  ];
  return lines.join('\n');
}

// Phase 4c resume applicability: when every pinned file for the task
// is present in the workspace and byte-exact (exact or LF-normalized —
// the same rule the post-run filesOk verdict uses), return the bytes
// keyed by file name so main() can restore them after the workspace
// wipe; otherwise null (resume misses and the run proceeds full).
function resumeSnapshotFor(workspace, task) {
  const snap = {};
  for (const [name, expected] of Object.entries(task.expectedSha256)) {
    const file = path.join(workspace, name);
    if (!fs.existsSync(file)) return null;
    const bytes = fs.readFileSync(file);
    if (sha256Hex(bytes) !== expected && sha256LfNormalized(bytes) !== expected) return null;
    snap[name] = bytes;
  }
  return snap;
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

function assertScratchHome(resolvedHome) {
  const parsed = path.parse(resolvedHome);
  if (resolvedHome === parsed.root || resolvedHome === ROOT || resolvedHome === os.homedir()) {
    throw new Error(`refusing to use "${resolvedHome}" as a scratch home`);
  }
}

function copyAuthInto(dirs, copyAuthFrom) {
  if (!copyAuthFrom) return false;
  const candidates = [
    path.join(copyAuthFrom, 'auth.json'),
    path.join(copyAuthFrom, '.config', 'kilo', 'auth.json'),
    path.join(copyAuthFrom, '.kilo', 'auth.json')
  ];
  const src = candidates.find((c) => fs.existsSync(c));
  if (!src) return false;
  for (const dir of dirs) fs.copyFileSync(src, path.join(dir, 'auth.json'));
  return true;
}

function baseConfigFor(model, providerConfig) {
  let provider = null;
  if (providerConfig) {
    provider = providerConfig.provider && typeof providerConfig.provider === 'object'
      ? providerConfig.provider
      : providerConfig;
    if (!provider || typeof provider !== 'object' || Array.isArray(provider)) {
      throw new Error('provider config must be a JSON object ({"provider": {...}} or a provider map)');
    }
  }
  return { model, ...(provider ? { provider } : {}) };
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
  assertScratchHome(resolvedHome);
  const baseConfig = baseConfigFor(model, providerConfig);
  const { applyWiring } = require('../wire-kilo');

  fs.rmSync(resolvedHome, { recursive: true, force: true });
  const dirs = [path.join(resolvedHome, '.config', 'kilo'), path.join(resolvedHome, '.kilo')];
  for (const dir of dirs) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'kilo.jsonc'), JSON.stringify(baseConfig, null, 2) + '\n');
  }
  const authCopied = copyAuthInto(dirs, copyAuthFrom);
  for (const dir of dirs) applyWiring({ configDir: dir, apply: true });

  const eccHits = scanForEcc(resolvedHome);
  if (eccHits.length > 0) {
    throw new Error(`provisionConductorOnlyHome: ECC trace survived provisioning (refusing to dispatch): ${JSON.stringify(eccHits)}`);
  }
  return { home: resolvedHome, dirs, authCopied, eccHits };
}

// Provision the ecc-only arm home: ECC asset dirs copied from the operator
// config (every conductor-* asset excluded), fresh kilo.jsonc with the
// explicit model (+ optional provider fragment/auth), NO Conductor wiring.
// Fails closed if any conductor-named asset survives the exclusion.
const ECC_ASSET_SUBDIRS = Object.freeze(['agents', 'skills', 'hooks', 'plugins', 'command', 'commands', 'instructions', 'prompts']);

// ECC agent files target Claude Code frontmatter; Kilo rejects the
// `tools:` key outright (live bisect 2026-12-29: `tools:` alone —
// capitalized or lowercase — makes the agent vanish from
// `kilo agent list`; `model: opus` alone is tolerated for listing
// but pins dispatch to a non-benchmark route). Normalization for
// copied scratch agents, frontmatter only, body byte-identical:
// drop `tools:` and `model:` keys (with continuation lines),
// ensure `mode: subagent`. Tool allowlists are NOT enforced under
// Kilo by this transform (documented caveat; bodies still state
// intent). Pure; idempotent.
const ECC_AGENT_DROP_KEYS = new Set(['tools', 'model']);
function normalizeEccAgentContent(content) {
  const text = String(content).replace(/\r\n/g, '\n');
  const lines = text.split('\n');
  if (lines[0] !== '---') return { content: text, changed: false };
  let close = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i] === '---') { close = i; break; }
  }
  if (close === -1) return { content: text, changed: false };
  const fm = [];
  let drop = false;
  let modeSeen = false;
  for (let i = 1; i < close; i++) {
    const line = lines[i];
    const keyMatch = /^([A-Za-z0-9_-]+):/.exec(line);
    if (keyMatch) {
      if (keyMatch[1] === 'mode') modeSeen = true;
      drop = ECC_AGENT_DROP_KEYS.has(keyMatch[1]);
      if (!drop) fm.push(line);
    } else if (drop && (/^\s/.test(line) || /^-\s/.test(line))) {
      // continuation of a dropped key — skip
    } else {
      drop = false;
      fm.push(line);
    }
  }
  if (!modeSeen) fm.push('mode: subagent');
  const out = ['---', ...fm, ...lines.slice(close)].join('\n');
  return { content: out, changed: out !== text };
}

function provisionEccHome({ home = DEFAULT_HOME, model, providerConfig = null, eccFroms = [], eccSkillsDirs = [], eccInstructions = [], copyAuthFrom = null } = {}) {
  if (!model || !String(model).includes('/')) {
    throw new Error('provisionEccHome: --model <provider/model> is required (no implicit route)');
  }
  const hasAssetSource = Array.isArray(eccFroms) && eccFroms.length > 0;
  const hasConfigSource = (Array.isArray(eccSkillsDirs) && eccSkillsDirs.length > 0)
    || (Array.isArray(eccInstructions) && eccInstructions.length > 0);
  if (!hasAssetSource && !hasConfigSource) {
    throw new Error('provisionEccHome: ECC sources required — pass --ecc-from <configDir> and/or --ecc-skills-dir / --ecc-instructions');
  }
  const resolvedHome = path.resolve(home);
  assertScratchHome(resolvedHome);
  const normalizedAgents = new Set();
  const baseConfig = baseConfigFor(model, providerConfig);
  if (eccSkillsDirs.length) baseConfig.skills = { paths: [...eccSkillsDirs] };
  if (eccInstructions.length) baseConfig.instructions = [...eccInstructions];

  fs.rmSync(resolvedHome, { recursive: true, force: true });
  const dirs = [path.join(resolvedHome, '.config', 'kilo'), path.join(resolvedHome, '.kilo')];
  for (const dir of dirs) fs.mkdirSync(dir, { recursive: true });

  for (const srcRoot of eccFroms) {
    for (const sub of ECC_ASSET_SUBDIRS) {
      const srcDir = path.join(srcRoot, sub);
      if (!fs.existsSync(srcDir)) continue;
      for (const dir of dirs) {
        fs.cpSync(srcDir, path.join(dir, sub), {
          recursive: true,
          filter: (src) => !/conductor/i.test(path.basename(src))
        });
      }
      if (sub === 'agents') {
        // Frontmatter-normalize copied ECC agents in place (see
        // normalizeEccAgentContent): Kilo will not load `tools:`.
        for (const dir of dirs) {
          const stack = [path.join(dir, sub)];
          while (stack.length) {
            const cur = stack.pop();
            let entries;
            try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch { continue; }
            for (const e of entries) {
              const full = path.join(cur, e.name);
              if (e.isDirectory()) stack.push(full);
              else if (e.isFile() && e.name.endsWith('.md')) {
                const norm = normalizeEccAgentContent(fs.readFileSync(full, 'utf8'));
                if (norm.changed) {
                  fs.writeFileSync(full, norm.content);
                  normalizedAgents.add(e.name);
                }
              }
            }
          }
        }
      }
    }
  }
  for (const dir of dirs) {
    fs.writeFileSync(path.join(dir, 'kilo.jsonc'), JSON.stringify(baseConfig, null, 2) + '\n');
  }
  const authCopied = copyAuthInto(dirs, copyAuthFrom);

  const conductorNameHits = [];
  const walk = (dir) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      const rel = path.relative(resolvedHome, full);
      if (/conductor/i.test(rel)) conductorNameHits.push(rel);
      if (e.isDirectory()) walk(full);
    }
  };
  walk(resolvedHome);
  if (conductorNameHits.length > 0) {
    throw new Error(`provisionEccHome: conductor assets survived exclusion (refusing dispatch): ${JSON.stringify(conductorNameHits)}`);
  }
  return { home: resolvedHome, dirs, authCopied, conductorNameHits, normalizedAgents: [...normalizedAgents].sort() };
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
  const out = {
    model: null, providerConfigPath: null, importProviderFrom: null, copyAuthFrom: null,
    home: DEFAULT_HOME, workspace: DEFAULT_WORKSPACE, tier: 'free', maxCost: null,
    timeoutMs: 600000, stallMs: 0, resume: false, help: false, auto: false,
    arm: 'conductor-only', agent: null, label: null, task: 'median3',
    resultsPath: null, eccFroms: [], eccSkillsDirs: [], eccInstructions: [], summarize: false
  };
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
    else if (a === '--stall-ms') out.stallMs = Number(argv[++i]) || 0;
    else if (a === '--resume') out.resume = true;
    else if (a === '--auto') out.auto = true;
    else if (a === '--arm') out.arm = argv[++i];
    else if (a === '--agent') out.agent = argv[++i];
    else if (a === '--label') out.label = argv[++i];
    else if (a === '--task') out.task = argv[++i];
    else if (a === '--results') out.resultsPath = argv[++i];
    else if (a === '--ecc-from') out.eccFroms.push(argv[++i]);
    else if (a === '--ecc-skills-dir') out.eccSkillsDirs.push(argv[++i]);
    else if (a === '--ecc-instructions') out.eccInstructions.push(argv[++i]);
    else if (a === '--summarize') {
      out.summarize = true;
      if (argv[i + 1] && !String(argv[i + 1]).startsWith('--')) out.resultsPath = argv[++i];
    }
    else if (a === '-h' || a === '--help') out.help = true;
    else throw new Error(`unknown argument "${a}"`);
  }
  return out;
}

// One ledger entry per run (comparison table source). Pure: the caller
// supplies the observed verdict fields.
function buildLedgerEntry(f) {
  return {
    protocolVersion: Object.prototype.hasOwnProperty.call(f, 'protocolVersion') ? f.protocolVersion : PROTOCOL_VERSION,
    label: f.label,
    arm: f.arm,
    agent: f.agent ?? null,
    task: f.task,
    model: f.model,
    tier: f.tier,
    ok: Boolean(f.ok),
    durationMs: f.durationMs ?? null,
    exitCode: f.exitCode ?? null,
    killed: f.killed ?? null,
    events: f.events ?? null,
    cost: f.cost ?? null,
    costKnown: Boolean(f.costKnown),
    dispatchOrder: f.dispatchOrder || [],
    dispatchOrderFromLog: f.dispatchOrderFromLog ?? null,
    negativeControlVerified: f.negativeControlVerified ?? null,
    eccHitsInHome: f.eccHitsInHome ?? null,
    eccInEventStream: f.eccInEventStream ?? null,
    filesOk: Boolean(f.filesOk),
    tests: f.tests || { pass: null, fail: null },
    resultBlockPresent: Boolean(f.resultBlockPresent),
    quotesPresent: f.quotesPresent ?? null,
    resume: f.resume ?? null
  };
}

// Group ledger entries by protocol|arm|task|model for the comparison table.
function summarizeResults(entries) {
  const groups = new Map();
  for (const e of entries || []) {
    const protocolVersion = Number.isInteger(e.protocolVersion) ? e.protocolVersion : 'legacy';
    const key = `${protocolVersion}|${e.arm}|${e.task}|${e.model}`;
    if (!groups.has(key)) {
      groups.set(key, {
        protocolVersion, arm: e.arm, task: e.task, model: e.model, runs: 0, okRuns: 0,
        negativeControlVerifiedRuns: 0,
        totalEvents: 0, totalCost: 0, unknownCostRuns: 0, totalDurationMs: 0, durationRuns: 0
      });
    }
    const g = groups.get(key);
    g.runs += 1;
    if (e.ok) g.okRuns += 1;
    if (e.negativeControlVerified === true) g.negativeControlVerifiedRuns += 1;
    if (Number.isFinite(e.events)) g.totalEvents += e.events;
    if (e.costKnown && Number.isFinite(e.cost)) g.totalCost += e.cost;
    else g.unknownCostRuns += 1;
    if (Number.isFinite(e.durationMs)) { g.totalDurationMs += e.durationMs; g.durationRuns += 1; }
  }
  return [...groups.values()].sort((a, b) => `${a.protocolVersion}|${a.arm}|${a.task}|${a.model}`.localeCompare(`${b.protocolVersion}|${b.arm}|${b.task}|${b.model}`)).map((g) => ({
    protocolVersion: g.protocolVersion,
    arm: g.arm,
    task: g.task,
    model: g.model,
    runs: g.runs,
    okRuns: g.okRuns,
    negativeControlVerifiedRuns: g.negativeControlVerifiedRuns,
    avgEvents: g.runs ? Math.round((g.totalEvents / g.runs) * 10) / 10 : null,
    totalCost: g.unknownCostRuns ? null : Math.round(g.totalCost * 10000) / 10000,
    unknownCostRuns: g.unknownCostRuns,
    avgDurationMs: g.durationRuns ? Math.round(g.totalDurationMs / g.durationRuns) : null
  }));
}

// Negative-control evidence check. Node prints numeric mismatches inline
// ('2 !== 999') but string mismatches as a +/- diff
// ("+ actual - expected" then "+ 'hello-world'" / "- 'wrong'" lines). Normalize
// whitespace runs to single spaces, then require one of the task's actual
// output fragments. Merely knowing the expected/actual values separately
// (e.g. from the cases list) does not satisfy this check.
function negativeControlMatches(finalText, task) {
  // Unfold literal \n/\t/\r escapes some models emit instead of real
  // newlines (observed live: combined slugify p4), then collapse whitespace.
  const normalized = String(finalText || '').replace(/\\n|\\t|\\r/g, ' ').replace(/\s+/g, ' ');
  return (task.negativeEvidence || []).some((snippet) => normalized.includes(snippet));
}

function runSummarize(resultsPath) {
  if (!fs.existsSync(resultsPath)) {
    console.error(JSON.stringify({ ok: false, error: `results ledger not found: ${resultsPath} (run an arm first)` }));
    return 1;
  }
  const entries = fs.readFileSync(resultsPath, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
  const summary = summarizeResults(entries);
  const lines = [
    '| protocol | arm | task | model | runs | ok | negative verified | avg events | total cost | avg duration ms |',
    '|---|---|---|---|---|---|---|---|---|---|',
    ...summary.map((s) => `| ${s.protocolVersion} | ${s.arm} | ${s.task} | ${s.model} | ${s.runs} | ${s.okRuns} | ${s.negativeControlVerifiedRuns} | ${s.avgEvents} | ${s.totalCost === null ? 'unknown' : s.totalCost} | ${s.avgDurationMs} |`)
  ];
  console.log(lines.join('\n'));
  console.log(JSON.stringify({ ok: true, resultsPath, entries: entries.length, summary }, null, 2));
  return 0;
}

// Summarize a raw Kilo event stream for verdict diagnostics: event-type
// counts, stream errors (bounded), and the final text tail. This is what
// makes a failed arm diagnosable from the verdict JSON alone (e.g. an
// early real-home CLI exit with almost no events).
// Diagnostics hardening: a quota-hung run presents as zero events with
// errors: [] because Kilo retries silently upstream. The decisive
// evidence lives in Kilo's own log (~/.local/share/kilo/log under the
// run's home): its last stream-error / AI_APICallError line names the
// actual failure (e.g. credential cooldown). Best-effort only - any
// failure yields null and never affects the run verdict.
const KILO_STREAM_ERROR_RE = /stream error|APICallError/i;
const KILO_LOG_TAIL_BYTES = 1 << 20;
const KILO_LOG_MAX_FILES = 5;
// Log-corroborated dispatch order: Kilo stream lines carry
// `agent=<id> mode=subagent` per subagent step. The event-based
// extraction misses some primary/dispatch shapes (observed live:
// orchestrator dispatching ECC `tdd-guide` by name with an empty
// event-based order), so the log is the secondary source.
// Consecutive duplicates collapse (one session emits many stream
// lines); parallel interleavings approximate. Best-effort only.
const KILO_SUBAGENT_STREAM_RE = /\bagent=([A-Za-z0-9_-]+) mode=subagent\b/;

function readLogTailLines(file, size) {
  const len = Math.min(size, KILO_LOG_TAIL_BYTES);
  if (len === 0) return [];
  const buf = Buffer.alloc(len);
  const fd = fs.openSync(file, 'r');
  try { fs.readSync(fd, buf, 0, len, size - len); } finally { fs.closeSync(fd); }
  return buf.toString('utf8').split(/\r?\n/);
}

function newestLogFiles(logDir) {
  return fs.readdirSync(logDir, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => ({ name: e.name, mtimeMs: fs.statSync(path.join(logDir, e.name)).mtimeMs }))
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, KILO_LOG_MAX_FILES);
}

function collectLogDispatchOrder(logDir) {
  try {
    if (!logDir || !fs.existsSync(logDir)) return [];
    const files = newestLogFiles(logDir).reverse(); // chronological
    const order = [];
    for (const { name } of files) {
      const file = path.join(logDir, name);
      for (const line of readLogTailLines(file, fs.statSync(file).size)) {
        const m = KILO_SUBAGENT_STREAM_RE.exec(line);
        if (m && order[order.length - 1] !== m[1]) order.push(m[1]);
      }
    }
    return order;
  } catch {
    return [];
  }
}

function resolveKiloLogDir(envHome, env = process.env) {
  const home = envHome || env.USERPROFILE || env.HOME;
  return home ? path.join(home, '.local', 'share', 'kilo', 'log') : null;
}

function latestKiloStreamError(logDir) {
  try {
    if (!logDir || !fs.existsSync(logDir)) return null;
    const entries = fs.readdirSync(logDir, { withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => ({ name: e.name, mtimeMs: fs.statSync(path.join(logDir, e.name)).mtimeMs }))
      .sort((a, b) => b.mtimeMs - a.mtimeMs)
      .slice(0, KILO_LOG_MAX_FILES);
    for (const { name } of entries) {
      const file = path.join(logDir, name);
      const size = fs.statSync(file).size;
      const len = Math.min(size, KILO_LOG_TAIL_BYTES);
      if (len === 0) continue;
      const buf = Buffer.alloc(len);
      const fd = fs.openSync(file, 'r');
      try { fs.readSync(fd, buf, 0, len, size - len); } finally { fs.closeSync(fd); }
      const lines = buf.toString('utf8').split(/\r?\n/);
      for (let i = lines.length - 1; i >= 0; i--) {
        if (KILO_STREAM_ERROR_RE.test(lines[i])) {
          return { file: name, line: lines[i].trim().slice(0, 300) };
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

function collectDiagnostics(events, { kiloLogDir = null } = {}) {
  const eventTypes = {};
  const errors = [];
  let finalText = '';
  for (const e of events || []) {
    const type = (e && e.type) || 'unknown';
    eventTypes[type] = (eventTypes[type] || 0) + 1;
    if (type === 'error') {
      const raw = e.error;
      const msg = (raw && raw.message) || (raw && raw.data && raw.data.message)
        || (typeof raw === 'string' ? raw : JSON.stringify(raw || e.part || {}));
      errors.push(String(msg).slice(0, 300));
    }
    if (type === 'text' && typeof e.part?.text === 'string') finalText = e.part.text;
  }
  return { eventTypes, errors: errors.slice(0, 5), finalText, finalTextTail: finalText.slice(-800), kiloStreamError: kiloLogDir ? latestKiloStreamError(kiloLogDir) : null, dispatchOrderFromLog: kiloLogDir ? collectLogDispatchOrder(kiloLogDir) : [] };
}

async function main(argv = process.argv.slice(2)) {
  let args;
  try { args = parseArgs(argv); } catch (e) {
    console.error(JSON.stringify({ ok: false, error: e.message }));
    return 2;
  }
  if (args.help) {
    console.log('usage: node scripts/iso/conductor-only-run.js --arm conductor-only|ecc-only|combined --model <provider/model> [--agent <name>] [--ecc-from <dir>] [--ecc-skills-dir <dir>] [--ecc-instructions <file>] [--provider-config <file>] [--import-provider-from <kilo.jsonc>] [--copy-auth-from <dir>] [--task median3|slugify] [--label <name>] [--tier free|paid|local] [--max-cost <n>] [--timeout-ms <n>] [--stall-ms <n>] [--resume] [--results <path>]');
    console.log('       node scripts/iso/conductor-only-run.js --summarize [results.jsonl]');
    return 0;
  }
  if (args.summarize) return runSummarize(args.resultsPath || DEFAULT_RESULTS);

  const usage = (msg) => { console.error(JSON.stringify({ ok: false, error: msg })); return 2; };
  if (!ARMS.includes(args.arm)) return usage(`--arm must be one of ${ARMS.join('|')}, got "${args.arm}"`);
  if (!TASKS[args.task]) return usage(`--task must be one of ${Object.keys(TASKS).join('|')}, got "${args.task}"`);
  if (args.arm === 'ecc-only' && !args.agent) return usage('--arm ecc-only requires --agent <ECC primary agent name> (see `kilo agent list`)');
  if (!args.model) return usage('--model <provider/model> is required — no implicit route (see header for auth options)');
  if (!['free', 'paid', 'local'].includes(args.tier)) return usage(`--tier must be free|paid|local, got "${args.tier}"`);
  if (args.tier === 'paid' && !(Number.isFinite(args.maxCost) && args.maxCost > 0)) {
    return usage('paid tier requires --max-cost <positive number> (spend cap; no silent fallback)');
  }

  let providerConfig = null;
  if (args.providerConfigPath && args.importProviderFrom) {
    return usage('pass only one provider source: --provider-config XOR --import-provider-from');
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

  const task = TASKS[args.task];
  const audience = args.arm === 'ecc-only' ? 'generic' : 'conductor';
  const agent = args.agent || 'conductor';
  const label = args.label || args.arm;

  let provisioned = null;
  let envHome = null;
  try {
    if (args.arm === 'conductor-only') {
      provisioned = provisionConductorOnlyHome({ home: args.home, model: args.model, providerConfig, copyAuthFrom: args.copyAuthFrom });
      envHome = provisioned.home;
    } else if (args.arm === 'ecc-only') {
      provisioned = provisionEccHome({ home: args.home, model: args.model, providerConfig, eccFroms: args.eccFroms, eccSkillsDirs: args.eccSkillsDirs, eccInstructions: args.eccInstructions, copyAuthFrom: args.copyAuthFrom });
      envHome = provisioned.home;
    }
  } catch (e) {
    console.error(JSON.stringify({ ok: false, stage: 'provision', arm: args.arm, error: e.message }));
    return 1;
  }

  const workspace = path.resolve(args.workspace);
  fs.mkdirSync(workspace, { recursive: true });
  // Phase 4c resume: snapshot pinned artifacts BEFORE the workspace
  // wipe; restore them after only when resumeSnapshotFor proves every
  // pinned file byte-exact. 'miss' (absent/mismatched) falls through
  // to a normal full run on the wiped workspace — recorded, never
  // silent. 'off' when --resume was not passed.
  let resumeState = args.resume ? 'miss' : 'off';
  const resumeSnapshot = args.resume ? resumeSnapshotFor(workspace, task) : null;
  for (const t of Object.values(TASKS)) {
    for (const f of Object.keys(t.files)) fs.rmSync(path.join(workspace, f), { force: true });
  }
  if (resumeSnapshot) {
    for (const [name, bytes] of Object.entries(resumeSnapshot)) fs.writeFileSync(path.join(workspace, name), bytes);
    resumeState = 'applied';
  }

  const { createKiloTransport } = require('./kilo-transport');
  const transport = createKiloTransport(envHome ? { envHome } : {});
  const startedAt = Date.now();
  const raw = await transport.run({
    model: args.model,
    agent,
    task: resumeState === 'applied' ? buildResumePrompt(args.task, audience) : buildTaskPrompt(args.task, audience),
    workspace,
    timeoutMs: args.timeoutMs,
    stallMs: args.stallMs,
    tier: args.tier,
    maxCost: args.tier === 'paid' ? args.maxCost : undefined,
    // combined runs in the operator's REAL home, where permissions may be
    // 'ask' and would auto-reject headless dispatch; the operator invoked
    // this run explicitly, in a scratch workspace. Isolated arms never
    // set --auto (no prompts arise there by construction).
    auto: args.arm === 'combined' || args.auto
  });
  const durationMs = Date.now() - startedAt;

  const events = Array.isArray(raw.events) ? raw.events : [];
  const dispatchOrder = [];
  for (const e of events) {
    if (e.type === 'tool_use' && e.part?.tool === 'task') {
      dispatchOrder.push(e.part?.state?.input?.subagent_type || e.part?.tool || 'task');
    }
  }
  const diagnostics = collectDiagnostics(events, { kiloLogDir: resolveKiloLogDir(envHome) });
  const finalText = diagnostics.finalText;
  const eccInStream = ECC_CONTENT_RE.test(JSON.stringify(events));

  const files = {};
  let filesOk = true;
  for (const [name, expected] of Object.entries(task.expectedSha256)) {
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
  const testRun = spawnSync(process.execPath, ['--test', task.testFile], { cwd: workspace, encoding: 'utf8', timeout: 120000 });
  const testOut = `${testRun.stdout || ''}\n${testRun.stderr || ''}`;
  const passM = testOut.match(/\bpass\s+(\d+)/);
  const failM = testOut.match(/\bfail\s+(\d+)/);
  if (passM) tests.pass = Number(passM[1]);
  if (failM) tests.fail = Number(failM[1]);

  const resultBlockPresent = finalText.includes(task.marker);
  // Evidence integrity: the reported negative control must carry the exact
  // mismatch from actually executing it (median3([1,2,100]) is 2, so
  // '2 !== 999'; slugify's Node diff is "+ 'hello-world' - 'wrong'"). A
  // paraphrased or miscomputed control fails ok even when the produced
  // files are byte-exact.
  const negativeControlVerified = negativeControlMatches(finalText, task);
  const quotesPresent = audience === 'conductor'
    ? (finalText.includes('Implement in the smallest verifiable increments') && finalText.includes('Attempt negative controls explicitly'))
    : null;

  const eccOk = args.arm === 'conductor-only' ? !eccInStream : true;
  const ok = raw.exitCode === 0 && !raw.killed && eccOk && filesOk
    && tests.pass === task.expectedPass && tests.fail === 0
    && resultBlockPresent && quotesPresent !== false && negativeControlVerified;

  const entry = buildLedgerEntry({
    protocolVersion: PROTOCOL_VERSION,
    label, arm: args.arm, agent, task: args.task, model: args.model, tier: args.tier,
    ok, durationMs, exitCode: raw.exitCode, killed: raw.killed || null,
    events: events.length, cost: raw.cost ?? null, costKnown: raw.costKnown ?? null,
    dispatchOrder, negativeControlVerified, eccHitsInHome: provisioned ? (provisioned.eccHits ? provisioned.eccHits.length : null) : null,
    eccInEventStream: eccInStream, filesOk, tests, resultBlockPresent, quotesPresent, resume: resumeState
  });
  const resultsPath = path.resolve(args.resultsPath || DEFAULT_RESULTS);
  let ledgerError = null;
  try {
    fs.mkdirSync(path.dirname(resultsPath), { recursive: true });
    fs.appendFileSync(resultsPath, JSON.stringify(entry) + '\n');
  } catch (e) { ledgerError = e.message; }

  console.log(JSON.stringify({
    ok,
    stage: 'complete',
    label,
    arm: args.arm,
    task: args.task,
    audience,
    agent,
    resume: resumeState,
    isolation: {
      home: provisioned ? provisioned.home : null,
      eccHitsInHome: provisioned ? (provisioned.eccHits || null) : null,
      eccInEventStream: eccInStream,
      authCopied: provisioned ? provisioned.authCopied : null,
      normalizedAgents: provisioned?.normalizedAgents ?? null
    },
    run: { exitCode: raw.exitCode, killed: raw.killed || null, events: events.length, cost: raw.cost ?? null, costKnown: raw.costKnown ?? null, durationMs },
    diagnostics: { eventTypes: diagnostics.eventTypes, errors: diagnostics.errors, finalTextTail: diagnostics.finalTextTail, kiloStreamError: diagnostics.kiloStreamError },
    dispatchOrderObserved: dispatchOrder,
    files,
    tests,
    resultBlockPresent,
    quotesPresent,
    negativeControlVerified,
    ledger: { path: resultsPath, appended: !ledgerError, error: ledgerError },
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
  SLUGIFY_JS,
  SLUGIFY_TEST,
  TASKS,
  EXPECTED_SHA256,
  DEFAULT_HOME,
  DEFAULT_WORKSPACE,
  DEFAULT_RESULTS,
  ARMS,
  PROTOCOL_VERSION,
  ECC_CONTENT_RE,
  buildTaskPrompt,
  buildResumePrompt,
  resumeSnapshotFor,
  scanForEcc,
  sha256Hex,
  sha256LfNormalized,
  provisionConductorOnlyHome,
  provisionEccHome,
  extractProviderConfig,
  parseArgs,
  buildLedgerEntry,
  summarizeResults,
  collectDiagnostics,
  collectLogDispatchOrder,
  latestKiloStreamError,
  resolveKiloLogDir,
  negativeControlMatches,
  main
};
