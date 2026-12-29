'use strict';

// run-combined-without-openrouter.js — retry11 remedy wrapper.
//
// scripts/bisect-negatable-server.js (anchored evidence, --multi)
// identified the `zapier` MCP server as the sole owner of a tool schema
// carrying `negatable` (the key Gemini rejects with a deterministic 400
// in the combined arm's real home). The server is hosted remotely, so
// its schema cannot be patched at the source. This wrapper therefore
// runs the combined comparison with ONLY the identified servers
// disabled (filename is legacy; --disable is generic):
//
//   1. back up kilo.jsonc (bytes + sha256; copy kept beside the config)
//   2. set enabled=false for each --disable server (default: zapier, the
//      sole anchored-bisect owner; only change; scripted edit)
//   3. verification probe: trivial Kilo dispatch on the pinned gemini
//      route must come back OUT (no negatable, generation succeeds).
//      IN => the offender search is incomplete: abort BEFORE the run.
//      INCONCLUSIVE (quota cooldown) => abort; re-run when route is up.
//   4. forward all args to scripts/iso/conductor-only-run.js (stdio inherited)
//   5. restore the original config bytes, sha256-verified, in a finally
//      path (and on SIGINT)
//
// Arm deviation (recorded in docs/WINDOWS-KILO-TESTING.md): combined runs
// in the operator's real home MINUS the disabled MCP servers. The
// comparison tasks (median3/slugify) use no MCP tools, so task semantics
// are unaffected; every other server stays enabled exactly as configured.
// Close VS Code and Kilo before running (the extension rewrites the
// config from memory and would clobber the toggle).
//
// Usage (operator machine, repo root):
//   node scripts/run-combined-without-openrouter.js -- --arm combined --task slugify --label combined-slugify --model "omniroute/gemini/gemini-3.1-flash-lite"
//   node scripts/run-combined-without-openrouter.js --disable zapier -- --arm combined ...
//   node scripts/run-combined-without-openrouter.js --dry-run -- --arm combined ...
// Wrapper flags (before `--`): --config <kilo.jsonc> --runner <path>
//   --disable <server[,server...]> --skip-probe --timeout-ms <ms> --dry-run

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { stripJsonc } = require('./diagnose-negatable-tool.js');
const { createKiloTransport } = require('./iso/kilo-transport.js');
const {
  classifyProbe, snapshotLogDir, collectDeltaText, filterEvidenceLines, sessionIdFromEvents, summarizeMatch, NEGATABLE_RE, sha256, MODEL, AGENT, TASK,
} = require('./bisect-negatable-server.js');

// Default disable target: the sole owner identified by the anchored
// multi-offender bisect (zapier). Override per run with --disable <csv>.
const TARGET_SERVER = 'zapier';
const DEFAULT_PROBE_TIMEOUT_MS = 120000;

// ---------------------------------------------------------------------------
// Pure helpers (unit-tested)
// ---------------------------------------------------------------------------

// Split argv into wrapper flags (before `--`) and runner passthrough.
// Unrecognized tokens before `--` are treated as passthrough prefix, so
// both `-- --arm combined` and `--arm combined` forms work.
function parseWrapperArgs(argv) {
  const out = { config: null, runner: null, disable: null, skipProbe: false, dryRun: false, timeoutMs: DEFAULT_PROBE_TIMEOUT_MS, help: false, passthrough: [] };
  const dd = argv.indexOf('--');
  const head = dd >= 0 ? argv.slice(0, dd) : argv;
  const tail = dd >= 0 ? argv.slice(dd + 1) : [];
  for (let i = 0; i < head.length; i++) {
    const a = head[i];
    if (a === '--config' && head[i + 1]) out.config = head[++i];
    else if (a === '--runner' && head[i + 1]) out.runner = head[++i];
    else if (a === '--disable' && head[i + 1]) out.disable = head[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--timeout-ms' && head[i + 1]) out.timeoutMs = Number(head[++i]) || DEFAULT_PROBE_TIMEOUT_MS;
    else if (a === '--skip-probe') out.skipProbe = true;
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--help' || a === '-h') out.help = true;
    else out.passthrough.push(a);
  }
  out.passthrough.push(...tail);
  return out;
}

// Return a deep-cloned config with mcp[serverName].enabled set; reports
// whether the server entry existed. Input is never mutated.
function applyToggle(cfg, serverName, enabled) {
  const next = structuredClone(cfg);
  const mcp = (next && next.mcp && typeof next.mcp === 'object') ? next.mcp : null;
  if (!mcp || !(serverName in mcp)) return { cfg: next, found: false };
  mcp[serverName] = { ...mcp[serverName], enabled };
  return { cfg: next, found: true };
}

// Multi-server variant: toggles every name; missing names are reported in
// `missing` (found=false) and left absent from the clone.
function applyToggleMany(cfg, serverNames, enabled) {
  let next = structuredClone(cfg);
  const missing = [];
  for (const name of serverNames) {
    const r = applyToggle(next, name, enabled);
    next = r.cfg;
    if (!r.found) missing.push(name);
  }
  return { cfg: next, found: missing.length === 0, missing };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const args = parseWrapperArgs(process.argv.slice(2));
  if (args.help) {
    console.log('usage: node scripts/run-combined-without-openrouter.js [--config <kilo.jsonc>] [--disable <server,...>] [--skip-probe] [--dry-run] -- <combined-runner args...>');
    return 0;
  }
  const disabledServers = (args.disable && args.disable.length > 0) ? args.disable : [TARGET_SERVER];
  const configPath = args.config
    || [path.join(os.homedir(), '.config', 'kilo', 'kilo.jsonc'), path.join(os.homedir(), '.kilo', 'kilo.jsonc')].find((p) => fs.existsSync(p))
    || path.join(os.homedir(), '.config', 'kilo', 'kilo.jsonc');
  const runnerPath = args.runner || path.join(__dirname, 'iso', 'conductor-only-run.js');

  let raw;
  try {
    raw = fs.readFileSync(configPath);
  } catch (err) {
    console.log(`CONFIG_UNREADABLE: ${configPath} (${err.message})`);
    return 1;
  }
  const originalHash = sha256(raw);
  const cfg = JSON.parse(stripJsonc(raw.toString('utf8')));
  const check = applyToggleMany(cfg, disabledServers, false);
  if (!check.found) {
    console.log(`SERVER_NOT_FOUND: no mcp entry for ${check.missing.join(', ')} in ${configPath} — nothing toggled, aborting before any write.`);
    return 1;
  }
  console.log(`CONFIG: ${configPath}`);
  console.log(`DISABLE_FOR_RUN: ${disabledServers.join(', ')} (bisect-identified negatable owners)`);
  if (args.dryRun) {
    console.log('DRY_RUN: would disable only those servers, probe, run:');
    console.log(`  node ${runnerPath} ${args.passthrough.join(' ')}`);
    console.log('DRY_RUN: no config writes, no dispatch.');
    return 0;
  }
  if (args.passthrough.length === 0) {
    console.log('NO_RUNNER_ARGS: pass the combined-runner arguments after -- (e.g. -- --arm combined --task slugify ...). Aborting before any write.');
    return 1;
  }

  const transport = createKiloTransport({ envHome: null });
  const verified = transport.verify();
  if (!verified.ok) {
    console.log(`KILO_UNAVAILABLE: ${verified.reason} — aborting before any config write.`);
    return 1;
  }

  const backupPath = `${configPath}.bak-openrouter-toggle`;
  fs.copyFileSync(configPath, backupPath);
  const restore = () => {
    fs.writeFileSync(configPath, raw);
    return sha256(fs.readFileSync(configPath)) === originalHash;
  };

  let child = null;
  const onSigint = () => {
    try { if (child) child.kill(); } catch { /* noop */ }
    try { restore(); } catch { /* hash check in finally reports */ }
    console.log('\nINTERRUPTED: config restored before exit.');
    process.exit(130);
  };
  process.on('SIGINT', onSigint);

  const workspace = path.join(__dirname, '..', 'session-state', 'iso', 'probe-workspace');
  const logDir = path.join(os.homedir(), '.local', 'share', 'kilo', 'log');

  let exitCode = 0;
  try {
    const toggled = applyToggleMany(cfg, disabledServers, false).cfg;
    fs.writeFileSync(configPath, JSON.stringify(toggled, null, 2) + '\n');
    console.log(`TOGGLED: ${disabledServers.map((n) => `mcp.${n}.enabled=false`).join(' ')} (all other servers untouched; backup at ${backupPath})`);

    if (!args.skipProbe) {
      fs.mkdirSync(workspace, { recursive: true });
      const beforeSnap = snapshotLogDir(logDir);
      const startedAtISO = new Date().toISOString();
      const res = await transport.run({ model: MODEL, agent: AGENT, task: TASK, workspace, timeoutMs: args.timeoutMs, auto: true });
      const sessionID = sessionIdFromEvents(res.events);
      const matchLines = filterEvidenceLines(collectDeltaText(beforeSnap, logDir), { startedAtISO, sessionID });
      const eventsText = JSON.stringify(res.events || []);
      const eventsEvidence = NEGATABLE_RE.test(eventsText);
      const text = `${matchLines.join('\n')}\n${eventsEvidence ? eventsText : ''}\n${res.killed || ''}`;
      const verdict = res.unavailable ? 'INCONCLUSIVE'
        : classifyProbe({ text, hasTextEvent: (res.events || []).some((e) => e && e.type === 'text'), exitCode: res.exitCode });
      const matchSource = eventsEvidence ? 'events' : (matchLines.length > 0 ? 'log' : 'none');
      console.log(`VERIFY_PROBE disabled=[${disabledServers.join(',')}] RESULT=${verdict} MATCH_SOURCE=${matchSource} session=${sessionID || 'unknown'} (exit=${res.exitCode}${res.killed ? ` killed=${String(res.killed).slice(0, 120)}` : ''})`);
      if (matchLines.length > 0) console.log(`  MATCH_LINE: ${summarizeMatch(matchLines[0])}`);
      if (verdict === 'IN') {
        console.log('ABORT: negatable still present with the identified offenders disabled — the offender search is incomplete (more owners exist).');
        console.log(`Combined run NOT started. Next: node scripts/bisect-negatable-server.js --multi --known-offenders ${disabledServers.join(',')}`);
        exitCode = 2;
      } else if (verdict === 'INCONCLUSIVE') {
        console.log('ABORT: verification probe inconclusive (quota cooldown/timeout). Combined run NOT started; config restored below.');
        console.log('Re-run this wrapper when the gemini route answers a clean file-body probe.');
        exitCode = 2;
      } else {
        console.log('VERIFIED: schema clean with offenders disabled — proceeding to combined run.');
      }
    } else {
      console.log('VERIFY_PROBE skipped (--skip-probe).');
    }

    if (exitCode === 0) {
      console.log(`RUNNING: node ${runnerPath} ${args.passthrough.join(' ')}`);
      child = spawn(process.execPath, [runnerPath, ...args.passthrough], {
        cwd: path.join(__dirname, '..'),
        env: process.env,
        stdio: 'inherit',
      });
      const code = await new Promise((resolve) => {
        child.on('error', () => resolve(1));
        child.on('close', (c) => resolve(c === null ? 1 : c));
      });
      console.log(`RUNNER_EXIT: ${code}`);
      exitCode = code === 0 ? 0 : 1;
    }
  } finally {
    process.removeListener('SIGINT', onSigint);
    let ok = false;
    try { ok = restore(); } catch (err) { console.log(`RESTORE_ERROR: ${err.message}`); }
    console.log(`CONFIG_RESTORED: ${ok} (sha256 ${ok ? 'match' : 'MISMATCH'}; backup kept at ${backupPath})`);
    if (!ok) exitCode = 1;
  }
  return exitCode;
}

if (require.main === module) {
  main().then((code) => process.exit(code)).catch((err) => {
    console.error(`fatal: ${String((err && err.message) || err).slice(0, 300)}`);
    console.error('If the config was mid-toggle, restore manually from kilo.jsonc.bak-openrouter-toggle.');
    process.exit(1);
  });
}

module.exports = { parseWrapperArgs, applyToggle, applyToggleMany, main, TARGET_SERVER };
