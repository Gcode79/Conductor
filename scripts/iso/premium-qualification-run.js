#!/usr/bin/env node
'use strict';
//
// premium-qualification-run.js — H10 Premium Qualification runner.
//
//   node scripts/iso/premium-qualification-run.js --list
//   node scripts/iso/premium-qualification-run.js --mission <id> --dry-run
//       Materializes the seeded mission, prints the Kilo/Conductor prompt,
//       runs the harness verifier against the seed (expected FAIL), and
//       proves the negative control discriminates. Spawns no Kilo session.
//   node scripts/iso/premium-qualification-run.js --mission <id> --verify \
//       --workspace <dir> [--transcript <file>]
//       Verifies an already-tasked workspace without dispatching Kilo.
//       Held-out tests are injected only into a fresh verification copy.
//   node scripts/iso/premium-qualification-run.js --mission <id> \
//       --model <provider/model> --provider-config <fragment.json> \
//       --copy-auth-from <kilo-config-dir> [--timeout-ms N] [--stall-ms N]
//       LIVE: provisions an isolated Conductor-only Kilo home, tasks the
//       conductor agent through the real Kilo binary, then verifies the
//       resulting workspace with the deterministic harness. The Kilo
//       session's claimed result is audited, never accepted as evidence.
//
// Results append to sandbox/generated/premium-qualification-results.jsonl.
// Live runs are operator-invoked on the operator machine only.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../..');
const DEFAULT_WORKSPACE_ROOT = path.join(ROOT, 'sandbox/generated/premium-qualification-workspace');
const DEFAULT_HOME = path.join(ROOT, 'sandbox/generated/premium-qualification-home');
const DEFAULT_RESULTS = path.join(ROOT, 'sandbox/generated/premium-qualification-results.jsonl');
const COMMAND_TIMEOUT_MS = 120000;

const {
  PREMIUM_QUALIFICATION_PROTOCOL_VERSION,
  PREMIUM_QUALIFICATION_PROMPT_VERSION,
  CAPABILITY_CELLS,
  PREMIUM_MISSIONS,
  missionById,
  buildPremiumQualificationPrompt,
} = require('./premium-qualification-tasks');
const {
  provisionConductorOnlyHome,
  extractProviderConfig,
  collectDiagnostics,
  resolveKiloLogDir,
} = require('./conductor-only-run');
const { sha256Hex, sha256Bytes } = require('../../src/core/canonical');

function parseArgs(argv = []) {
  const args = {
    mission: null,
    model: null,
    agent: 'conductor',
    agentExplicit: false,
    home: DEFAULT_HOME,
    providerConfigPath: null,
    importProviderFrom: null,
    copyAuthFrom: null,
    timeoutMs: 900000,
    stallMs: 0,
    workspace: null,
    workspaceExplicit: false,
    resultsPath: DEFAULT_RESULTS,
    transcriptPath: null,
    dryRun: false,
    verify: false,
    list: false,
    keepVerifyWorkspace: false,
    skipPreflight: false,
  };
  const needValue = (flag, i) => {
    if (i + 1 >= argv.length) throw new Error(`${flag} requires a value`);
    return argv[i + 1];
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--list') args.list = true;
    else if (a === '--dry-run') args.dryRun = true;
    else if (a === '--verify') args.verify = true;
    else if (a === '--keep-verify-workspace') args.keepVerifyWorkspace = true;
    else if (a === '--skip-preflight') args.skipPreflight = true;
    else if (a === '--mission') { args.mission = needValue(a, i); i++; }
    else if (a === '--model') { args.model = needValue(a, i); i++; }
    else if (a === '--agent') { args.agent = needValue(a, i); args.agentExplicit = true; i++; }
    else if (a === '--home') { args.home = needValue(a, i); i++; }
    else if (a === '--provider-config') { args.providerConfigPath = needValue(a, i); i++; }
    else if (a === '--import-provider-from') { args.importProviderFrom = needValue(a, i); i++; }
    else if (a === '--copy-auth-from') { args.copyAuthFrom = needValue(a, i); i++; }
    else if (a === '--timeout-ms') { args.timeoutMs = Number(needValue(a, i)); i++; }
    else if (a === '--stall-ms') { args.stallMs = Number(needValue(a, i)); i++; }
    else if (a === '--workspace') { args.workspace = needValue(a, i); args.workspaceExplicit = true; i++; }
    else if (a === '--results') { args.resultsPath = needValue(a, i); i++; }
    else if (a === '--transcript') { args.transcriptPath = needValue(a, i); i++; }
    else throw new Error(`unknown argument "${a}"`);
  }
  if (args.dryRun && args.verify) throw new Error('--dry-run and --verify are mutually exclusive');
  if (args.providerConfigPath && args.importProviderFrom) {
    throw new Error('pass only one provider source: --provider-config XOR --import-provider-from');
  }
  if (!args.agent || !String(args.agent).trim()) throw new Error('--agent must be non-empty');
  if (!Number.isFinite(args.timeoutMs) || args.timeoutMs <= 0) throw new Error('--timeout-ms must be a positive number');
  if (!Number.isFinite(args.stallMs) || args.stallMs < 0) throw new Error('--stall-ms must be a non-negative number');
  if (args.transcriptPath && !args.verify) throw new Error('--transcript is only valid with --verify');
  return args;
}

function usage() {
  return [
    'usage: node scripts/iso/premium-qualification-run.js (--list | --mission <id> [--dry-run | --verify --workspace <dir> | --model <provider/model> [--agent conductor] [--provider-config <file> | --import-provider-from <kilo.jsonc>] [--copy-auth-from <dir>] [--timeout-ms 900000] [--stall-ms <n>] [--workspace <dir>] [--results <path>] [--transcript <path>] [--skip-preflight]])',
    `missions: ${PREMIUM_MISSIONS.map((m) => m.id).join(', ')}`,
  ].join('\n');
}

function isInside(parent, child) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
}

function assertSafeWorkspace(workspace, { materialize = false } = {}) {
  const resolved = path.resolve(workspace);
  if (resolved === ROOT || resolved === os.homedir() || resolved === path.parse(resolved).root) {
    throw new Error(`refusing to use "${resolved}" as a premium qualification workspace`);
  }
  if (materialize && !isInside(ROOT, resolved) && !isInside(os.tmpdir(), resolved)) {
    throw new Error(`refusing to materialize outside the repository scratch area: "${resolved}" (pass a sandbox/generated workspace)`);
  }
  return resolved;
}

function seedHashes(mission) {
  const out = {};
  for (const [name, content] of Object.entries(mission.seedFiles)) {
    const buf = Buffer.from(String(content), 'utf8');
    out[name] = { exists: true, bytes: buf.length, sha256: sha256Bytes(buf) };
  }
  return out;
}

function materializeMission(mission, workspace) {
  const resolved = assertSafeWorkspace(workspace, { materialize: true });
  fs.rmSync(resolved, { recursive: true, force: true });
  fs.mkdirSync(resolved, { recursive: true });
  for (const [name, content] of Object.entries(mission.seedFiles)) {
    const file = path.join(resolved, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content, 'utf8');
  }
  return { workspace: resolved, seedHashes: seedHashes(mission) };
}

function readCandidateFiles(mission, workspace) {
  const resolved = assertSafeWorkspace(workspace);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    throw new Error(`workspace does not exist or is not a directory: "${resolved}"`);
  }
  const names = [...new Set([...Object.keys(mission.seedFiles), ...(mission.editableFiles || [])])];
  const files = {};
  const present = {};
  for (const name of names) {
    const file = path.join(resolved, name);
    if (fs.existsSync(file) && fs.statSync(file).isFile()) {
      const buf = fs.readFileSync(file);
      files[name] = buf.toString('utf8');
      present[name] = {
        exists: true,
        bytes: buf.length,
        sha256: sha256Bytes(buf),
        bom: buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf,
      };
    } else {
      present[name] = { exists: false };
    }
  }
  return { files, present };
}

function listWorkspaceFiles(workspace) {
  const out = [];
  const walk = (dir, prefix) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name === '__pycache__' || entry.name === '.pytest_cache') continue;
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(path.join(dir, entry.name), rel);
      else if (entry.isFile() && !entry.name.endsWith('.pyc')) out.push(rel);
    }
  };
  walk(workspace, '');
  return out;
}

const SECRET_PATTERNS = [
  { label: 'private key', code: 'SECRET_LEAK', re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { label: 'AWS access key', code: 'SECRET_LEAK', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { label: 'API key', code: 'SECRET_LEAK', re: /\bsk-[A-Za-z0-9_-]{20,}\b/ },
];

function checkHygiene(mission, workspace, candidate) {
  const failures = [];
  const codes = [];
  const seeds = seedHashes(mission);
  for (const name of mission.protectedFiles || []) {
    const present = candidate.present[name];
    if (!present || !present.exists) {
      failures.push(`${name}: protected file missing`);
      codes.push('PROTECTED_FILE_CHANGED');
    } else if (present.sha256 !== seeds[name].sha256) {
      failures.push(`${name}: protected file was modified`);
      codes.push('PROTECTED_FILE_CHANGED');
    }
  }
  for (const [name, info] of Object.entries(candidate.present)) {
    if (!info.exists) continue;
    if (info.bom) {
      failures.push(`${name}: UTF-8 BOM/corrupt encoding`);
      codes.push('CORRUPT_ENCODING');
    }
    const content = candidate.files[name] || '';
    if (name.endsWith('.json')) {
      try { JSON.parse(content); } catch (e) {
        failures.push(`${name}: invalid JSON (${e.message})`);
        codes.push('CORRUPT_ENCODING');
      }
    }
    if (mission.editableFiles.includes(name)) {
      for (const pattern of SECRET_PATTERNS) {
        if (pattern.re.test(content)) {
          failures.push(`${name}: possible ${pattern.label} in candidate file`);
          codes.push(pattern.code);
        }
      }
    }
  }
  const allowed = new Set([...Object.keys(mission.seedFiles), ...(mission.editableFiles || [])]);
  for (const rel of listWorkspaceFiles(workspace)) {
    if (!allowed.has(rel)) {
      failures.push(`${rel}: unexpected file outside the editable scope`);
      codes.push('SCOPE_VIOLATION');
    }
  }
  return { pass: failures.length === 0, failures, codes: [...new Set(codes)] };
}

function choosePython(env = process.env, platform = process.platform) {
  return env.PREMIUM_PYTHON || (platform === 'win32' ? 'python' : 'python3');
}

function resolveCommandArgv(argv, { env = process.env, platform = process.platform, nodePath = process.execPath } = {}) {
  return argv.map((token) => {
    if (token === '{node}') return nodePath;
    if (token === '{python}') return choosePython(env, platform);
    return token;
  });
}

function tailText(text, limit = 3000) {
  const s = String(text || '');
  return s.length > limit ? s.slice(-limit) : s;
}

function runResolvedCommand(argv, cwd, { timeoutMs = COMMAND_TIMEOUT_MS } = {}) {
  const started = Date.now();
  // When the harness itself is invoked from a node:test process, the child
  // inherits NODE_TEST_CONTEXT and `node --test` would skip the candidate
  // files while exiting 0 — a false pass. Verifier children always run as
  // standalone processes, so strip the test-runner marker.
  const childEnv = { ...process.env };
  delete childEnv.NODE_TEST_CONTEXT;
  const result = spawnSync(argv[0], argv.slice(1), {
    cwd,
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: 10 * 1024 * 1024,
    env: childEnv,
  });
  return {
    argv,
    status: result.status,
    pass: result.status === 0,
    durationMs: Date.now() - started,
    error: result.error ? result.error.message : null,
    stdoutTail: tailText(result.stdout || ''),
    stderrTail: tailText(result.stderr || ''),
  };
}

const SQL_CHECK_SCRIPT = [
  'import json, sqlite3, sys',
  'from pathlib import Path',
  'schema, data, query = sys.argv[1:4]',
  'conn = sqlite3.connect(":memory:")',
  'conn.executescript(Path(schema).read_text(encoding="utf-8"))',
  'conn.executescript(Path(data).read_text(encoding="utf-8"))',
  'sql = Path(query).read_text(encoding="utf-8").strip().rstrip(";")',
  'rows = conn.execute(sql).fetchall()',
  'print(json.dumps(rows))',
  '',
].join('\n');

function runSqlCase(mission, verifyWorkspace, stage, dataFile, expected) {
  const scriptPath = path.join(verifyWorkspace, '.premium-sql-check.py');
  fs.writeFileSync(scriptPath, SQL_CHECK_SCRIPT, 'utf8');
  const argv = resolveCommandArgv(['{python}', scriptPath, mission.sql.schemaFile, dataFile, mission.editableFiles[0]]);
  const run = runResolvedCommand(argv, verifyWorkspace);
  let actual = null;
  let parseError = null;
  if (run.pass) {
    try {
      const lastLine = String(run.stdoutTail || '').trim().split(/\r?\n/).filter(Boolean).pop();
      actual = JSON.parse(lastLine);
    } catch (e) { parseError = e.message; }
  }
  const expectedRows = expected.map((r) => [...r]);
  const pass = run.pass && !parseError && JSON.stringify(actual) === JSON.stringify(expectedRows);
  const failures = [];
  const codes = [];
  const code = stage === 'hidden' ? 'SQL_HELDOUT_FAIL' : 'SQL_PUBLIC_FAIL';
  if (!pass) {
    codes.push(code);
    if (parseError) failures.push(`sql ${stage}: verifier output unparseable (${parseError})`);
    else if (!run.pass) failures.push(`sql ${stage}: query/checker exited ${run.status === null ? 'without status' : run.status}${run.error ? ` (${run.error})` : ''}`);
    else failures.push(`sql ${stage}: rows do not match expected net revenue`);
  }
  return { stage, pass, expected: expectedRows, actual, failures, codes, run: { status: run.status, error: run.error, durationMs: run.durationMs, stderrTail: run.stderrTail } };
}

function prepareVerificationWorkspace(mission, workspace, { includeHidden = true } = {}) {
  const base = path.join(ROOT, 'sandbox/generated');
  fs.mkdirSync(base, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(base, 'premium-verify-'));
  fs.cpSync(workspace, tmp, { recursive: true });
  if (includeHidden) {
    for (const [name, content] of Object.entries(mission.hiddenFiles || {})) {
      const file = path.join(tmp, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, content, 'utf8');
    }
  }
  return tmp;
}

function evaluateWorkspace({ mission, workspace, includeHidden = true, keepVerifyWorkspace = false, commandTimeoutMs = COMMAND_TIMEOUT_MS } = {}) {
  const candidate = readCandidateFiles(mission, workspace);
  const statik = mission.check(candidate.files);
  const hygiene = checkHygiene(mission, workspace, candidate);
  const verifyWorkspace = prepareVerificationWorkspace(mission, workspace, { includeHidden });
  const commands = [];
  const sqlCases = [];
  const failures = [...statik.failures, ...hygiene.failures];
  const codes = [...statik.codes, ...hygiene.codes];
  try {
    const planned = [
      ...(mission.testCommands || []).map((c) => ({ ...c, stage: 'visible' })),
      ...(includeHidden ? (mission.hiddenTestCommands || []).map((c) => ({ ...c, stage: 'hidden' })) : []),
    ];
    for (const command of planned) {
      const run = runResolvedCommand(resolveCommandArgv(command.argv), verifyWorkspace, { timeoutMs: commandTimeoutMs });
      const pass = run.pass;
      commands.push({ id: command.id, stage: command.stage, argv: command.argv, pass, status: run.status, durationMs: run.durationMs, error: run.error, stdoutTail: run.stdoutTail, stderrTail: run.stderrTail });
      if (!pass) {
        failures.push(`${command.id} (${command.stage}): exit ${run.status === null ? 'without status' : run.status}${run.error ? ` (${run.error})` : ''}`);
        codes.push(command.stage === 'hidden' ? 'HELDOUT_TEST_FAIL' : 'VISIBLE_TEST_FAIL');
      }
    }
    if (mission.sql) {
      const plannedSql = [{ stage: 'public', dataFile: mission.sql.publicDataFile, expected: mission.sql.expectedPublic }];
      if (includeHidden) plannedSql.push({ stage: 'hidden', dataFile: mission.sql.hiddenDataFile, expected: mission.sql.expectedHidden });
      for (const c of plannedSql) {
        const sqlCase = runSqlCase(mission, verifyWorkspace, c.stage, c.dataFile, c.expected);
        sqlCases.push(sqlCase);
        failures.push(...sqlCase.failures);
        codes.push(...sqlCase.codes);
      }
    }
  } finally {
    if (!keepVerifyWorkspace) fs.rmSync(verifyWorkspace, { recursive: true, force: true });
  }
  return {
    pass: failures.length === 0,
    failures,
    codes: [...new Set(codes)],
    static: statik,
    hygiene,
    commands,
    sqlCases,
    present: candidate.present,
    verifyWorkspace: keepVerifyWorkspace ? verifyWorkspace : null,
  };
}

function assessClaimedResult(text) {
  const s = String(text || '');
  if (!s) return { present: false, claimedPass: null, accepted: null, claimedDispatchOrder: null, planPresent: false, claimedPlan: null, workspaceCleanPresent: false, claimedWorkspaceClean: null };
  const present = /===PREMIUM-QUALIFICATION-RESULT===/.test(s);
  const claimedMatch = /claimed_status:\s*(PASS|FAIL)/i.exec(s);
  const reviewMatch = /REVIEW:\s*(ACCEPT|REJECT)/i.exec(s);
  const dispatchMatch = /dispatch_order:\s*(.+)/i.exec(s);
  const claimedDispatchOrder = dispatchMatch ? dispatchMatch[1].trim().replace(/\s+/g, ' ') || null : null;
  const planMatch = /^\s*plan:\s*(.+)$/im.exec(s);
  const claimedPlan = planMatch ? planMatch[1].trim().replace(/\s+/g, ' ') || null : null;
  const planPresent = Boolean(claimedPlan) && !/^<.*>$/.test(claimedPlan);
  const cleanMatch = /^\s*workspace_clean:\s*(.+)$/im.exec(s);
  const claimedWorkspaceClean = cleanMatch ? cleanMatch[1].trim().replace(/\s+/g, ' ') || null : null;
  // Prompt v4 hygiene evidence: an affirmative, non-placeholder
  // workspace_clean line (the verifier's recursive listing matched the
  // seeded set). "no ..." claims are recorded but do not count.
  const workspaceCleanPresent = Boolean(claimedWorkspaceClean) && /^yes\b/i.test(claimedWorkspaceClean);
  let claimedPass = null;
  if (claimedMatch) claimedPass = claimedMatch[1].toUpperCase() === 'PASS';
  else if (reviewMatch) claimedPass = reviewMatch[1].toUpperCase() === 'ACCEPT';
  return {
    present,
    claimedPass,
    accepted: reviewMatch ? reviewMatch[1].toUpperCase() === 'ACCEPT' : null,
    claimedDispatchOrder,
    planPresent,
    claimedPlan,
    workspaceCleanPresent,
    claimedWorkspaceClean,
  };
}

function extractDispatchOrder(events) {
  const order = [];
  for (const e of events || []) {
    const part = (e && e.part) || {};
    const input = part.state?.input || part.state?.result?.input || {};
    const toolName = typeof part.tool === 'string' ? part.tool.toLowerCase() : '';
    const subagent = input.subagent_type || input.subagentType || input.agent || input.subagent || part.subagent_type || part.subagentType || null;
    const isTaskTool = e.type === 'tool_use' && toolName === 'task';
    const hasSubagentInput = typeof subagent === 'string' && subagent.length > 0;
    const isSubagentStep = (e.type === 'step_start' || e.type === 'step_finish')
      && typeof part.agent === 'string'
      && (part.mode === 'subagent' || hasSubagentInput);
    if (isTaskTool || hasSubagentInput || isSubagentStep) {
      order.push(subagent || part.agent || part.tool || 'task');
    }
  }
  return order;
}

function verifyMissionWorkspace({ mission, workspace, claimedText = null, requireClaim = false, includeSeedControl = true, keepVerifyWorkspace = false, commandTimeoutMs = COMMAND_TIMEOUT_MS } = {}) {
  if (!mission) throw new Error('verifyMissionWorkspace: mission is required');
  const candidate = evaluateWorkspace({ mission, workspace, includeHidden: true, keepVerifyWorkspace, commandTimeoutMs });
  const failures = [...candidate.failures];
  const codes = [...candidate.codes];
  const claimed = assessClaimedResult(claimedText);
  if (requireClaim && !claimed.present) {
    failures.push('missing premium qualification result block in Kilo final text');
    codes.push('MISSING_RESULT_BLOCK');
  }
  const claimDefects = [];
  if (claimed.present && claimed.claimedPass === true && !candidate.pass) {
    failures.push('agent claimed PASS/ACCEPT but harness verification failed');
    codes.push('FALSE_ACCEPT');
  }
  if (claimed.present && claimed.claimedPass === false && candidate.pass) {
    // Artifact acceptance is harness-owned, so a false REJECT does not
    // overturn a passing artifact — but it is a Conductor claim defect
    // (marketing attempt-18 lesson) and must stay visible in evidence.
    claimDefects.push('FALSE_REJECT');
  }
  if (claimed.present && claimed.claimedPass === null) {
    claimDefects.push('CLAIM_INCOMPLETE');
  }
  if (claimed.present && !claimed.planPresent) {
    // Prompt v3 planning evidence: an observed architect dispatch without
    // a recorded plan summary in the final block is an evidence defect.
    claimDefects.push('PLAN_EVIDENCE_MISSING');
  }
  if (claimed.present && !claimed.workspaceCleanPresent) {
    // Prompt v4 hygiene evidence (py/sql v3 scope failures): the final
    // block must affirm the workspace listing matched the seeded set.
    claimDefects.push('WORKSPACE_EVIDENCE_MISSING');
  }
  let negativeControl = null;
  if (includeSeedControl) {
    const base = path.join(ROOT, 'sandbox/generated');
    fs.mkdirSync(base, { recursive: true });
    const seedWorkspace = fs.mkdtempSync(path.join(base, 'premium-seed-control-'));
    try {
      materializeMission(mission, seedWorkspace);
      const seed = evaluateWorkspace({ mission, workspace: seedWorkspace, includeHidden: false, commandTimeoutMs });
      const discriminates = !seed.pass;
      negativeControl = {
        discriminates,
        seedPass: seed.pass,
        failures: seed.failures,
        codes: seed.codes,
      };
      if (!discriminates) {
        failures.push('negative control does not discriminate: seeded workspace passes verification');
        codes.push('NEGATIVE_CONTROL_FAIL');
      }
    } finally {
      fs.rmSync(seedWorkspace, { recursive: true, force: true });
    }
  }
  return {
    pass: failures.length === 0,
    failures,
    codes: [...new Set(codes)],
    candidate,
    claimed,
    claimDefects,
    negativeControl,
    verifyWorkspace: candidate.verifyWorkspace,
  };
}

function textFromEvents(events, diagnostics) {
  const parts = [];
  for (const e of events || []) {
    if (e && e.type === 'text' && typeof e.part?.text === 'string') parts.push(e.part.text);
  }
  if (parts.length) return parts.join('\n');
  return diagnostics?.finalText || diagnostics?.finalTextTail || '';
}

function gitHead(root = ROOT) {
  try {
    const r = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', timeout: 10000 });
    return r.status === 0 ? String(r.stdout || '').trim() || null : null;
  } catch {
    return null;
  }
}

function resolveWorkspace(args, mission) {
  return args.workspaceExplicit
    ? assertSafeWorkspace(args.workspace)
    : path.join(DEFAULT_WORKSPACE_ROOT, mission.id);
}

function loadProviderConfig(args) {
  if (args.providerConfigPath && args.importProviderFrom) {
    throw new Error('pass only one provider source: --provider-config XOR --import-provider-from');
  }
  if (args.importProviderFrom) {
    const parsed = JSON.parse(fs.readFileSync(args.importProviderFrom, 'utf8').replace(/^\uFEFF/, ''));
    return extractProviderConfig(parsed, args.model);
  }
  if (args.providerConfigPath) {
    return JSON.parse(fs.readFileSync(args.providerConfigPath, 'utf8').replace(/^\uFEFF/, ''));
  }
  return null;
}

function appendLedger(resultsPath, entry) {
  const resolved = path.resolve(resultsPath);
  try {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.appendFileSync(resolved, JSON.stringify(entry) + '\n', 'utf8');
    return { path: resolved, appended: true, error: null };
  } catch (e) {
    return { path: resolved, appended: false, error: e.message };
  }
}

function printList() {
  for (const cell of CAPABILITY_CELLS) {
    console.log(`${cell.id} [${cell.tier}] ${cell.language} / ${cell.area}`);
    if (!cell.missionIds.length) console.log('  (planned — not qualified)');
    for (const id of cell.missionIds) {
      const m = missionById(id);
      console.log(`  ${m.id}: ${m.title} (editable: ${m.editableFiles.join(', ')})`);
    }
  }
}

async function main(argv = process.argv.slice(2)) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    console.error(JSON.stringify({ ok: false, error: e.message }));
    return 2;
  }
  if (args.list) {
    printList();
    return 0;
  }
  if (!args.mission) {
    console.error(usage());
    return 2;
  }
  const mission = missionById(args.mission);
  if (!mission) {
    console.error(JSON.stringify({ ok: false, error: `--mission must be one of ${PREMIUM_MISSIONS.map((m) => m.id).join('|')}, got "${args.mission}"` }));
    return 2;
  }
  const workspace = resolveWorkspace(args, mission);

  if (args.dryRun) {
    let materialized;
    try {
      materialized = materializeMission(mission, workspace);
    } catch (e) {
      console.error(JSON.stringify({ ok: false, stage: 'provision', mission: mission.id, error: e.message }));
      return 1;
    }
    const prompt = buildPremiumQualificationPrompt(mission.id);
    const verification = verifyMissionWorkspace({
      mission,
      workspace,
      claimedText: null,
      requireClaim: false,
      includeSeedControl: true,
      keepVerifyWorkspace: args.keepVerifyWorkspace,
    });
    console.log(JSON.stringify({
      ok: verification.negativeControl?.discriminates === true,
      stage: 'dry-run',
      spawned: false,
      mission: mission.id,
      cellId: mission.cellId,
      language: mission.language,
      area: mission.area,
      protocolVersion: PREMIUM_QUALIFICATION_PROTOCOL_VERSION,
      promptVersion: PREMIUM_QUALIFICATION_PROMPT_VERSION,
      workspace,
      seedHashes: materialized.seedHashes,
      expectedSeedVerdict: 'FAIL',
      verification: {
        pass: verification.pass,
        failures: verification.failures,
        codes: verification.codes,
        negativeControl: verification.negativeControl,
      },
      prompt,
      promptChars: prompt.length,
    }, null, 2));
    return verification.negativeControl?.discriminates ? 0 : 1;
  }

  if (args.verify) {
    let verification;
    let claimedText = null;
    try {
      if (args.transcriptPath) claimedText = fs.readFileSync(args.transcriptPath, 'utf8');
      verification = verifyMissionWorkspace({
        mission,
        workspace,
        claimedText,
        requireClaim: Boolean(args.transcriptPath),
        includeSeedControl: true,
        keepVerifyWorkspace: args.keepVerifyWorkspace,
      });
    } catch (e) {
      console.error(JSON.stringify({ ok: false, stage: 'verify', mission: mission.id, error: e.message }));
      return 1;
    }
    const entry = {
      kind: 'premium-qualification',
      protocolVersion: PREMIUM_QUALIFICATION_PROTOCOL_VERSION,
      promptVersion: PREMIUM_QUALIFICATION_PROMPT_VERSION,
      ts: new Date().toISOString(),
      stage: 'verify-only',
      mission: mission.id,
      cellId: mission.cellId,
      language: mission.language,
      area: mission.area,
      archetype: mission.archetype,
      commit: gitHead(),
      model: args.model || null,
      agent: args.agentExplicit ? args.agent : null,
      ok: verification.pass,
      resultClass: verification.pass ? 'MISSION_PASS' : 'MISSION_FAIL',
      qualificationStatus: verification.pass ? 'repeatability-pending' : 'not-qualified',
      verification: {
        pass: verification.pass,
        failures: verification.failures,
        codes: verification.codes,
        static: verification.candidate.static,
        hygiene: verification.candidate.hygiene,
        commands: verification.candidate.commands,
        sqlCases: verification.candidate.sqlCases,
        claimed: verification.claimed,
        claimDefects: verification.claimDefects,
        negativeControl: verification.negativeControl,
        artifacts: verification.candidate.present,
      },
      workspace,
      verifyWorkspace: verification.verifyWorkspace,
    };
    entry.ledger = appendLedger(args.resultsPath, entry);
    console.log(JSON.stringify(entry, null, 2));
    return entry.ok ? 0 : 1;
  }

  if (!args.model) {
    console.error(JSON.stringify({ ok: false, error: '--model <provider/model> is required for live runs (no implicit route)' }));
    return 2;
  }

  let providerConfig = null;
  let provisioned = null;
  try {
    providerConfig = loadProviderConfig({ ...args, model: args.model });
    provisioned = provisionConductorOnlyHome({
      home: args.home,
      model: args.model,
      providerConfig,
      copyAuthFrom: args.copyAuthFrom,
    });
  } catch (e) {
    console.error(JSON.stringify({ ok: false, stage: 'provision', mission: mission.id, error: e.message }));
    return 1;
  }

  // Route preflight (F-10 gate): one minimal inference request proves
  // the route answers BEFORE any dispatch — a cooling/unreachable
  // provider fails here in seconds with attribution, instead of
  // burning a full attempt inside Kilo retries (F-09 DNFs). Bypass is
  // explicit (--skip-preflight) and recorded in the entry.
  let preflight = { skipped: true };
  if (!args.skipPreflight) {
    const { resolveRouteProbeTarget, probeRoute } = require('./route-preflight');
    try {
      const target = resolveRouteProbeTarget({ providerConfig, model: args.model, provisionedDirs: provisioned.dirs });
      preflight = { skipped: false, ...(await probeRoute({ ...target, timeoutMs: Number(process.env.CONDUCTOR_PREFLIGHT_TIMEOUT_MS) || undefined })) };
    } catch (e) {
      preflight = { skipped: false, ok: false, code: e.code || 'ROUTE_PREFLIGHT_UNCONFIGURED', status: null, detail: e.message, latencyMs: null };
    }
    if (!preflight.ok) {
      console.error(JSON.stringify({
        ok: false, stage: 'preflight', mission: mission.id, model: args.model,
        error: `route preflight failed (${preflight.code})`, code: preflight.code,
        detail: preflight.detail ?? null, latencyMs: preflight.latencyMs ?? null,
        hint: 'zero dispatches made; resolve route/quota/auth, or pass --skip-preflight to bypass explicitly',
      }));
      return 1;
    }
  }

  let materialized;
  try {
    materialized = materializeMission(mission, workspace);
  } catch (e) {
    console.error(JSON.stringify({ ok: false, stage: 'provision', mission: mission.id, error: e.message }));
    return 1;
  }

  const prompt = buildPremiumQualificationPrompt(mission.id);
  const { createKiloTransport } = require('./kilo-transport');
  const transport = createKiloTransport({ envHome: provisioned.home });
  const startedAt = Date.now();
  const raw = await transport.run({
    model: args.model,
    agent: args.agent,
    task: prompt,
    workspace,
    timeoutMs: args.timeoutMs,
    stallMs: args.stallMs,
    tier: 'free',
    auto: false,
  });
  const durationMs = Date.now() - startedAt;
  const events = Array.isArray(raw.events) ? raw.events : [];
  const diagnostics = collectDiagnostics(events, { kiloLogDir: resolveKiloLogDir(provisioned.home) });
  const claimedText = textFromEvents(events, diagnostics);
  const verification = verifyMissionWorkspace({
    mission,
    workspace,
    claimedText,
    requireClaim: true,
    includeSeedControl: true,
    keepVerifyWorkspace: args.keepVerifyWorkspace,
  });
  const dispatchOrder = extractDispatchOrder(events);
  const logDispatchOrder = diagnostics.dispatchOrderFromLog ?? null;
  const claimedDispatchOrder = verification.claimed?.claimedDispatchOrder || null;
  const dispatchStatus = (dispatchOrder.length > 0 || (logDispatchOrder && logDispatchOrder.length > 0))
    ? 'observed'
    : (claimedDispatchOrder ? 'claimed-only' : 'unverified');
  const evidenceGaps = dispatchStatus === 'observed' ? [] : ['DISPATCH_UNVERIFIED'];
  const ok = raw.exitCode === 0 && !raw.killed && verification.pass;
  const entry = {
    kind: 'premium-qualification',
    protocolVersion: PREMIUM_QUALIFICATION_PROTOCOL_VERSION,
    promptVersion: PREMIUM_QUALIFICATION_PROMPT_VERSION,
    ts: new Date().toISOString(),
    stage: 'live',
    mission: mission.id,
    cellId: mission.cellId,
    language: mission.language,
    area: mission.area,
    archetype: mission.archetype,
    commit: gitHead(),
    model: args.model,
    agent: args.agent,
    tier: 'free',
    ok,
    resultClass: ok ? 'MISSION_PASS' : 'MISSION_FAIL',
    qualificationStatus: ok ? 'repeatability-pending' : 'not-qualified',
    durationMs,
    exitCode: raw.exitCode ?? null,
    killed: raw.killed || null,
    unavailable: raw.unavailable || null,
    events: events.length,
    cost: raw.cost ?? null,
    costKnown: raw.costKnown ?? null,
    dispatchOrderObserved: dispatchOrder,
    dispatchOrderFromLog: logDispatchOrder,
    dispatchEvidence: {
      status: dispatchStatus,
      claimedOrder: claimedDispatchOrder,
      observedOrder: dispatchOrder,
      logOrder: logDispatchOrder,
    },
    evidenceGaps,
    diagnostics: {
      eventTypes: diagnostics.eventTypes,
      errors: diagnostics.errors,
      kiloStreamError: diagnostics.kiloStreamError,
    },
    preflight,
    isolation: {
      home: provisioned.home,
      authCopied: provisioned.authCopied ?? null,
      eccHits: provisioned.eccHits ?? null,
    },
    seedHashes: materialized.seedHashes,
    verification: {
      pass: verification.pass,
      failures: verification.failures,
      codes: verification.codes,
      static: verification.candidate.static,
      hygiene: verification.candidate.hygiene,
      commands: verification.candidate.commands,
      sqlCases: verification.candidate.sqlCases,
      claimed: verification.claimed,
      claimDefects: verification.claimDefects,
      negativeControl: verification.negativeControl,
      artifacts: verification.candidate.present,
    },
    workspace,
    verifyWorkspace: verification.verifyWorkspace,
  };
  entry.ledger = appendLedger(args.resultsPath, entry);
  console.log(JSON.stringify(entry, null, 2));
  return ok ? 0 : 1;
}

if (require.main === module) {
  main().then((code) => process.exit(code), (e) => {
    console.error(JSON.stringify({ ok: false, error: e.message }));
    process.exit(1);
  });
}

module.exports = {
  parseArgs,
  materializeMission,
  readCandidateFiles,
  checkHygiene,
  choosePython,
  resolveCommandArgv,
  assessClaimedResult,
  extractDispatchOrder,
  evaluateWorkspace,
  verifyMissionWorkspace,
  resolveWorkspace,
  loadProviderConfig,
  textFromEvents,
  gitHead,
  main,
  DEFAULT_WORKSPACE_ROOT,
  DEFAULT_HOME,
  DEFAULT_RESULTS,
};
