'use strict';

// bisect-negatable-server.js — find WHICH enabled MCP server owns the
// `negatable` tool schema that Gemini rejected in retry10, by bisecting
// with Kilo itself (the only client holding the OAuth tokens: direct
// unauthenticated tools/list returned 401 for 9 of 11 servers — see
// scripts/find-negatable-owner.js output recorded in
// docs/WINDOWS-KILO-TESTING.md).
//
// Method: Kilo is dispatched on the pinned gemini route with a trivial
// prompt, once per candidate subset (servers toggled via `enabled` in
// kilo.jsonc between probes):
//   - offender enabled  -> Gemini 400s on the schema within seconds
//                          (fail-fast, no generation quota burned): the
//                          log/event stream contains "negatable"  => IN
//   - offender disabled -> the tiny prompt simply succeeds          => OUT
//   - quota cooldown / timeout with no signal                       => INCONCLUSIVE
//     (one retry after a 70s wait, then abort with config restored)
//
// Safety: the original config bytes are backed up (sha256 recorded, copy
// kept beside the config), every write is a scripted re-serialization of
// the parsed config with only `enabled` flags changed, and the original
// bytes are restored in a finally path (and on SIGINT) and verified
// byte-identical. Close VS Code and Kilo before running — the extension
// rewrites the config from memory and would clobber the toggles.
// Read-only with respect to everything except the config during the run;
// probe sessions land in session-state/iso/probe-workspace/.
//
// Usage (operator machine, repo root):
//   node scripts/bisect-negatable-server.js [--dry-run] [--config <kilo.jsonc>]
//                                           [--timeout-ms <ms>] [--wait-ms <ms>]
// Paste the FOUND / PROBE lines back.

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { stripJsonc } = require('./diagnose-negatable-tool.js');
const { createKiloTransport } = require('./iso/kilo-transport.js');

const MODEL = 'omniroute/gemini/gemini-3.1-flash-lite';
const AGENT = 'conductor';
const TASK = 'Reply with the single word: OK. Do not use any tools.';
const DEFAULT_PROBE_TIMEOUT_MS = 120000;
const DEFAULT_WAIT_MS = 70000;

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function candidatesFromConfig(cfg) {
  const mcp = (cfg && cfg.mcp && typeof cfg.mcp === 'object') ? cfg.mcp : {};
  return Object.entries(mcp)
    .filter(([, v]) => v && typeof v === 'object' && v.enabled !== false)
    .map(([name]) => name);
}

// Classify one probe. text = log delta + serialized events + killed reason.
//   IN           offender was enabled (negatable seen)
//   OUT          generation succeeded (offender not in enabled set)
//   INCONCLUSIVE no trustworthy signal (cooldown/timeout/unavailable)
function classifyProbe({ text, hasTextEvent, exitCode }) {
  const t = String(text || '');
  if (t.includes('negatable')) return 'IN';
  if (hasTextEvent || exitCode === 0) return 'OUT';
  return 'INCONCLUSIVE';
}

function newestKiloLog(logDir) {
  let entries;
  try { entries = fs.readdirSync(logDir).filter((n) => /\.log$/.test(n)); } catch { return null; }
  let best = null;
  for (const name of entries) {
    const full = path.join(logDir, name);
    try {
      const m = fs.statSync(full).mtimeMs;
      if (!best || m > best.mtimeMs) best = { full, mtimeMs: m };
    } catch { /* skip */ }
  }
  return best ? best.full : null;
}

function readSince(file, offset) {
  if (!file) return '';
  try {
    const size = fs.statSync(file).size;
    const start = offset <= size ? offset : Math.max(0, size - 2 * 1024 * 1024);
    const len = size - start;
    if (len <= 0) return '';
    const fd = fs.openSync(file, 'r');
    try {
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, start);
      return buf.toString('utf8');
    } finally { fs.closeSync(fd); }
  } catch { return ''; }
}

// --- Anchored probe evidence -------------------------------------------------
// A probe verdict must rest on evidence from THAT probe: log lines at/after
// the probe start timestamp and (when known) carrying the probe's session
// id, or 'negatable' inside the probe's own event stream. An unanchored
// log-delta read can re-surface historical negatable lines after rotation
// or offset drift (observed: phase-0 OUT on the first bisect run, IN on a
// later identical run), so delta text alone is never trusted directly.

function snapshotLogDir(logDir) {
  const snap = new Map();
  let names;
  try { names = fs.readdirSync(logDir); } catch { return snap; }
  for (const name of names) {
    if (!/\.log$/.test(name)) continue;
    const full = path.join(logDir, name);
    try {
      const st = fs.statSync(full);
      snap.set(full, { size: st.size, ino: st.ino });
    } catch { /* skip unreadable */ }
  }
  return snap;
}

function readRange(file, start, end) {
  try {
    const len = Math.max(0, end - start);
    if (len <= 0) return '';
    const fd = fs.openSync(file, 'r');
    try {
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, start);
      return buf.toString('utf8');
    } finally { fs.closeSync(fd); }
  } catch { return ''; }
}

// Text appended across all .log files since the snapshot (new/shrunk files
// contribute their full current content, capped to the last 4 MiB).
function collectDeltaText(beforeSnap, logDir) {
  const after = snapshotLogDir(logDir);
  const chunks = [];
  for (const [file, info] of after) {
    const before = beforeSnap.get(file);
    let start = 0;
    if (before && before.ino === info.ino && info.size >= before.size) start = before.size;
    else if (info.size > 4 * 1024 * 1024) start = info.size - 4 * 1024 * 1024;
    chunks.push(readRange(file, start, info.size));
  }
  return chunks.join('\n');
}

function lineTimestamp(line) {
  const m = line.match(/timestamp=(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)/)
    || line.match(/\b(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\b/);
  return m ? m[1] : null;
}

// Evidence keyword: 'negatable' NOT followed by a word char or hyphen.
// This rejects false hits where the substring is part of a path segment
// (e.g. a workspace dir literally named 'negatable-probe' appears in the
// session-created log line) while keeping genuine forms: "negatable"
// quoted in error text, the JSON key "negatable":, or a bare word.
const NEGATABLE_RE = /negatable(?![\w-])/;

// Keep only negatable lines belonging to this probe: timestamp >= start
// (when the line carries one) and, when sessionID is known, session match.
function filterEvidenceLines(text, { startedAtISO, sessionID }) {
  return String(text || '')
    .split(/\r?\n/)
    .filter((line) => NEGATABLE_RE.test(line))
    .filter((line) => {
      const ts = lineTimestamp(line);
      if (ts && startedAtISO && ts < startedAtISO) return false;
      if (sessionID) return line.includes(sessionID);
      return true;
    });
}

function sessionIdFromEvents(events) {
  for (const e of events || []) {
    if (!e || typeof e !== 'object') continue;
    if (typeof e.sessionID === 'string' && e.sessionID) return e.sessionID;
    if (e.part && typeof e.part.sessionID === 'string' && e.part.sessionID) return e.part.sessionID;
    if (e.session && typeof e.session.id === 'string' && e.session.id) return e.session.id;
  }
  return null;
}

function summarizeMatch(line) {
  const s = String(line || '');
  const m = s.match(NEGATABLE_RE);
  if (!m) return s.replace(/\s+/g, ' ').slice(0, 200);
  const start = Math.max(0, m.index - 80);
  const end = Math.min(s.length, m.index + m[0].length + 120);
  return `${start > 0 ? '…' : ''}${s.slice(start, end).replace(/\s+/g, ' ')}${end < s.length ? '…' : ''}`;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseArgs(argv) {
  const args = { config: null, dryRun: false, timeoutMs: DEFAULT_PROBE_TIMEOUT_MS, waitMs: DEFAULT_WAIT_MS, help: false, multi: false, knownOffenders: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--config' && argv[i + 1]) args.config = argv[++i];
    else if (argv[i] === '--timeout-ms' && argv[i + 1]) args.timeoutMs = Number(argv[++i]) || DEFAULT_PROBE_TIMEOUT_MS;
    else if (argv[i] === '--wait-ms' && argv[i + 1]) args.waitMs = Number(argv[++i]) || DEFAULT_WAIT_MS;
    else if (argv[i] === '--known-offenders' && argv[i + 1]) args.knownOffenders = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if (argv[i] === '--multi') args.multi = true;
    else if (argv[i] === '--dry-run') args.dryRun = true;
    else if (argv[i] === '--help' || argv[i] === '-h') args.help = true;
    else { console.error(`unknown argument: ${argv[i]}`); args.help = true; }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('usage: node scripts/bisect-negatable-server.js [--dry-run] [--config <kilo.jsonc>] [--timeout-ms <ms>] [--wait-ms <ms>]');
    return 0;
  }
  const configPath = args.config
    || [path.join(os.homedir(), '.config', 'kilo', 'kilo.jsonc'), path.join(os.homedir(), '.kilo', 'kilo.jsonc')].find((p) => fs.existsSync(p))
    || path.join(os.homedir(), '.config', 'kilo', 'kilo.jsonc');

  let raw;
  try {
    raw = fs.readFileSync(configPath);
  } catch (err) {
    console.log(`CONFIG_UNREADABLE: ${configPath} (${err.message})`);
    return 1;
  }
  const originalHash = sha256(raw);
  const cfg = JSON.parse(stripJsonc(raw.toString('utf8')));
  const candidates = candidatesFromConfig(cfg);
  console.log(`CONFIG: ${configPath}`);
  console.log(`CANDIDATES_ENABLED: ${candidates.length}: ${candidates.join(', ')}`);
  if (candidates.length === 0) {
    console.log('NO_CANDIDATES: no enabled MCP servers in config - nothing to bisect.');
    return 0;
  }
  if (args.dryRun) {
    console.log('DRY_RUN: no config writes, no Kilo dispatch.');
    console.log('PLAN: probe 1 = all candidates disabled (builtin check); then ' + (args.multi ? 'recursive multi-offender search' : 'binary search (single offender)') + ' over the candidate list,');
    console.log('      toggling only `enabled` flags between probes; config restored byte-identical at the end.');
    return 0;
  }

  const transport = createKiloTransport({ envHome: null });
  const verified = transport.verify();
  if (!verified.ok) {
    console.log(`KILO_UNAVAILABLE: ${verified.reason} — aborting before any config write.`);
    return 1;
  }
  console.log(`KILO: ${verified.path} version=${(verified.version || []).join('.')}`);

  const backupPath = `${configPath}.bak-negatable-bisect`;
  fs.copyFileSync(configPath, backupPath);
  let restored = false;
  const restore = () => {
    fs.writeFileSync(configPath, raw);
    const ok = sha256(fs.readFileSync(configPath)) === originalHash;
    restored = ok;
    return ok;
  };
  const onSigint = () => {
    try { restore(); } catch { /* reported below via hash check */ }
    console.log('\nINTERRUPTED: config restored before exit.');
    process.exit(130);
  };
  process.on('SIGINT', onSigint);

  const workspace = path.join(__dirname, '..', 'session-state', 'iso', 'probe-workspace');
  fs.mkdirSync(workspace, { recursive: true });
  const logDir = path.join(os.homedir(), '.local', 'share', 'kilo', 'log');

  const writeEnabledSet = (enabledNames) => {
    const set = new Set(enabledNames);
    const next = JSON.parse(stripJsonc(raw.toString('utf8')));
    for (const name of candidates) {
      if (next.mcp && next.mcp[name]) next.mcp[name].enabled = set.has(name);
    }
    fs.writeFileSync(configPath, JSON.stringify(next, null, 2) + '\n');
  };

  const probe = async (enabledNames, label) => {
    writeEnabledSet(enabledNames);
    const beforeSnap = snapshotLogDir(logDir);
    const startedAtISO = new Date().toISOString();
    const started = Date.now();
    const res = await transport.run({
      model: MODEL, agent: AGENT, task: TASK, workspace,
      timeoutMs: args.timeoutMs, auto: true,
    });
    const elapsed = Date.now() - started;
    const sessionID = sessionIdFromEvents(res.events);
    const matchLines = filterEvidenceLines(collectDeltaText(beforeSnap, logDir), { startedAtISO, sessionID });
    const eventsText = JSON.stringify(res.events || []);
    const eventsEvidence = NEGATABLE_RE.test(eventsText);
    const text = `${matchLines.join('\n')}\n${eventsEvidence ? eventsText : ''}\n${res.killed || ''}`;
    const hasTextEvent = (res.events || []).some((e) => e && e.type === 'text');
    const verdict = res.unavailable ? 'INCONCLUSIVE' : classifyProbe({ text, hasTextEvent, exitCode: res.exitCode });
    const secs = (elapsed / 1000).toFixed(1);
    const matchSource = eventsEvidence ? 'events' : (matchLines.length > 0 ? 'log' : 'none');
    const detail = res.unavailable ? `unavailable: ${String(res.killed || '').slice(0, 120)}`
      : res.killed ? `killed: ${String(res.killed).slice(0, 120)}`
      : `exit=${res.exitCode} events=${(res.events || []).length}`;
    console.log(`PROBE ${label} enabled=[${enabledNames.join(',')}] RESULT=${verdict} MATCH_SOURCE=${matchSource} session=${sessionID || 'unknown'} (${secs}s ${detail})`);
    if (matchLines.length > 0) console.log(`  MATCH_LINE: ${summarizeMatch(matchLines[0])}`);
    return verdict;
  };

  const probeWithRetry = async (enabledNames, label) => {
    let verdict = await probe(enabledNames, label);
    if (verdict === 'INCONCLUSIVE') {
      console.log(`WAIT ${Math.round(args.waitMs / 1000)}s for quota window, then retry ${label} ...`);
      await sleep(args.waitMs);
      verdict = await probe(enabledNames, `${label}-retry`);
    }
    return verdict;
  };

  let exitCode = 0;
  try {
    console.log('\nPhase 0: all candidates disabled (builtin-tool check).');
    const phase0 = await probeWithRetry([], 'phase0-none');
    if (phase0 === 'IN') {
      console.log('FOUND_BUILTIN: negatable appears with ZERO MCP servers enabled — the schema is a Kilo builtin tool, not an MCP tool.');
      console.log('NEXT: bundle-level inspection/patch route (no MCP server to patch or disable).');
    } else if (phase0 === 'INCONCLUSIVE') {
      console.log('ABORT: phase-0 probe inconclusive twice (route/quota signal absent). Investigation incomplete; config restored.');
      console.log('NEXT: re-run when the gemini route is responsive (a clean file-body probe first), unchanged otherwise.');
      exitCode = 2;
    } else if (args.multi) {
      console.log('\nPhase 1 (multi): recursive search for ALL offenders (IN = >=1 in set, OUT = none).');
      const offenders = [];
      const unknownKnown = args.knownOffenders.filter((n) => !candidates.includes(n));
      if (unknownKnown.length > 0) {
        console.log(`ABORT: --known-offenders not in candidate list: ${unknownKnown.join(', ')}`);
        exitCode = 2;
      } else {
        offenders.push(...args.knownOffenders);
        const pool = candidates.filter((n) => !args.knownOffenders.includes(n));
        console.log(`Known offenders (seeded, not re-probed): ${args.knownOffenders.join(', ') || '(none)'}`);
        let aborted = false;
        let abortList = [];
        const search = async (list) => {
          if (aborted || list.length === 0) return;
          const verdict = await probeWithRetry(list, `multi-${list.length}`);
          if (verdict === 'OUT') return;
          if (verdict === 'INCONCLUSIVE') { aborted = true; abortList = list; return; }
          if (list.length === 1) { offenders.push(list[0]); console.log(`OFFENDER_FOUND: ${list[0]}`); return; }
          const half = list.slice(0, Math.ceil(list.length / 2));
          await search(half);
          await search(list.slice(half.length));
        };
        await search(pool);
        if (aborted) {
          console.log(`ABORT: multi search probe inconclusive twice. Offenders so far: ${offenders.join(', ') || '(none)'}. Still unknown: ${abortList.join(', ')}`);
          console.log('Re-run later (config restored) with --known-offenders <offenders-so-far>.');
          exitCode = 2;
        } else {
          const enabledFinal = candidates.filter((n) => !offenders.includes(n));
          const verify = await probeWithRetry(enabledFinal, 'multi-verify');
          if (verify === 'OUT') {
            console.log(`FOUND_SERVERS: ${offenders.join(',')}`);
            console.log('NEXT: disable exactly these servers for combined runs (scripts/run-combined-without-openrouter.js --disable <csv>).');
          } else {
            console.log(`VERIFY_FAILED: residual verdict=${verify} with offenders disabled — search incomplete or a builtin is also involved. Known offenders: ${offenders.join(', ')}`);
            exitCode = 2;
          }
        }
      }
    } else {
      console.log('\nPhase 1: binary search over candidates.');
      let cand = [...candidates];
      let aborted = false;
      while (cand.length > 1) {
        const half = cand.slice(0, Math.ceil(cand.length / 2));
        const verdict = await probeWithRetry(half, `bisect-${half.length}-of-${cand.length}`);
        if (verdict === 'IN') {
          cand = half;
        } else if (verdict === 'OUT') {
          cand = cand.slice(half.length);
        } else {
          aborted = true;
          console.log(`ABORT: bisect probe inconclusive twice. Still-possible owners: ${cand.join(', ')}`);
          console.log('Re-run later (config restored) — the search restarts from scratch.');
          break;
        }
      }
      if (aborted) {
        exitCode = 2;
      } else {
        console.log(`FOUND server=${cand[0]}`);
        console.log('NEXT: hosted-remote owner cannot be patched at source; use a per-server');
        console.log('config toggle for combined runs (or a conversion-layer strip) — patch step follows.');
      }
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
    console.error(`fatal: ${String(err && err.message || err).slice(0, 300)}`);
    console.error('If the config was mid-toggle, restore manually from kilo.jsonc.bak-negatable-bisect.');
    process.exit(1);
  });
}

module.exports = { classifyProbe, candidatesFromConfig, sha256: sha256, main, newestKiloLog, readSince, MODEL, AGENT, TASK, parseArgs, snapshotLogDir, collectDeltaText, filterEvidenceLines, sessionIdFromEvents, summarizeMatch, NEGATABLE_RE };
