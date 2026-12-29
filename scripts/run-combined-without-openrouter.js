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
//   node scripts/run-combined-without-openrouter.js --proxy -- --arm combined ...
//   node scripts/run-combined-without-openrouter.js --dry-run -- --arm combined ...
// Wrapper flags (before `--`): --config <kilo.jsonc> --runner <path>
//   --disable <server[,server...]> --proxy [--proxy-port <p>] [--upstream <url>] [--pace-ms <ms>]
//   [--retry-on-quota <n>] [--cooldown-ms <ms>]
//   --skip-probe --timeout-ms <ms> --dry-run
//
// --proxy mode (Phase 3b): instead of disabling servers, rewrite the
// provider baseURL(s) on the upstream port to the local dialect proxy
// (scripts/dialect-proxy.js) for the run's duration — ALL MCP servers
// stay enabled at full fidelity while extension keys are stripped in
// flight. Config is backed up and restored byte-identical either way.
//
// --retry-on-quota <n> (Phase 4c): after a quota-attributed DNF
// (runner ok:false with in-band kiloStreamError — credential
// exhaustion, the observed free-quota shape), sleep --cooldown-ms
// (default 300000) and re-run the runner with --resume appended, up
// to n retries. The runner restores byte-exact pinned artifacts and
// re-enters verification-only, so a fresh credential window needs
// only verifier+reviewer dispatches. Non-quota failures never retry.
// Config rewrite and proxy stay up across attempts; restore runs
// once in finally (SIGINT restores + exits immediately, including
// mid-cooldown).

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const net = require('node:net');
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
// Unrecognized tokens before `--` are collected as `unknown` and fail
// closed in main() (USAGE_ERROR, exit 2, before any config write):
// silently forwarding them to the runner turns a wrapper-flag typo
// (or a stale build that lacks the flag) into a misleading runner
// error after a wasted probe. Runner arguments require the `--`
// separator — every documented invocation already uses it.
function parseWrapperArgs(argv) {
  const out = { config: null, runner: null, disable: null, proxy: false, proxyPort: 20129, upstream: null, paceMs: 0, retryOnQuota: 0, cooldownMs: 300000, skipProbe: false, dryRun: false, timeoutMs: DEFAULT_PROBE_TIMEOUT_MS, help: false, passthrough: [], unknown: [] };
  const dd = argv.indexOf('--');
  const head = dd >= 0 ? argv.slice(0, dd) : argv;
  const tail = dd >= 0 ? argv.slice(dd + 1) : [];
  for (let i = 0; i < head.length; i++) {
    const a = head[i];
    if (a === '--config' && head[i + 1]) out.config = head[++i];
    else if (a === '--runner' && head[i + 1]) out.runner = head[++i];
    else if (a === '--disable' && head[i + 1]) out.disable = head[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--proxy') out.proxy = true;
    else if (a === '--proxy-port' && head[i + 1]) out.proxyPort = Number(head[++i]) || out.proxyPort;
    else if (a === '--upstream' && head[i + 1]) out.upstream = head[++i];
    else if (a === '--pace-ms' && head[i + 1]) out.paceMs = Math.max(0, Number(head[++i]) || 0);
    else if (a === '--retry-on-quota' && head[i + 1]) out.retryOnQuota = Math.max(0, Math.floor(Number(head[++i])) || 0);
    else if (a === '--cooldown-ms' && head[i + 1]) out.cooldownMs = Math.max(0, Number(head[++i]) || 0);
    else if (a === '--timeout-ms' && head[i + 1]) out.timeoutMs = Number(head[++i]) || DEFAULT_PROBE_TIMEOUT_MS;
    else if (a === '--skip-probe') out.skipProbe = true;
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--help' || a === '-h') out.help = true;
    else out.unknown.push(a);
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

// Rewrite provider baseURL(s) whose URL port equals fromPort to
// toOrigin (protocol://host:port), preserving any path suffix. Walks
// only the cfg.provider subtree; provider id = first key segment.
// Returns { cfg: clone, replaced: [{ provider, path, fromOrigin }] }.
// Input is never mutated. Pure (unit-tested).
function rewriteBaseUrls(cfg, fromPort, toOrigin) {
  const next = structuredClone(cfg);
  const replaced = [];
  const re = new RegExp(`^http://[^/]+:${fromPort}(?=/|$)`);
  const walk = (node, trail) => {
    if (Array.isArray(node)) { node.forEach((v, i) => walk(v, [...trail, i])); return; }
    if (node && typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) {
        if (typeof v === 'string') {
          const m = v.match(re);
          if (m) {
            node[k] = toOrigin + v.slice(m[0].length);
            replaced.push({ provider: trail[0] !== undefined ? String(trail[0]) : '(root)', path: trail.concat(k).join('.'), fromOrigin: m[0] });
            continue;
          }
        }
        walk(v, [...trail, k]);
      }
    }
  };
  if (next && typeof next === 'object' && next.provider && typeof next.provider === 'object') {
    walk(next.provider, []);
  }
  return { cfg: next, replaced };
}

// Phase 4c retry loop: extract the runner's final JSON result from
// its captured stdout (tolerant of any preamble; null when absent —
// no parse, no retry, fail-safe). The runner prints one pretty JSON
// object to stdout at completion; early errors go to stderr (inherited,
// not captured).
function parseRunnerResult(text) {
  if (!text) return null;
  const start = text.indexOf('{');
  if (start < 0) return null;
  try { return JSON.parse(text.slice(start)); } catch { return null; }
}

// Quota attribution predicate (Phase 4c): retry only on an honest,
// in-band credential-exhaustion DNF — ok:false AND a kiloStreamError
// captured from the Kilo log. Absence of the signal is absence of
// evidence: no retry (schema failures, pin mismatches, and usage
// errors never match).
function isQuotaAttributed(result) {
  return !!result && result.ok === false && !!(result.diagnostics && result.diagnostics.kiloStreamError);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitForPort(port, host = '127.0.0.1', timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeoutMs;
    const attempt = () => {
      const sock = net.connect({ port, host });
      sock.once('connect', () => { sock.end(); resolve(); });
      sock.once('error', () => {
        sock.destroy();
        if (Date.now() > deadline) reject(new Error(`port ${port} on ${host} not ready within ${timeoutMs}ms`));
        else setTimeout(attempt, 100);
      });
    };
    attempt();
  });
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
  if (args.unknown.length > 0) {
    console.log(`USAGE_ERROR: unrecognized wrapper flag(s): ${args.unknown.join(' ')} (wrapper flags: --config --runner --disable --proxy --proxy-port --upstream --pace-ms --retry-on-quota --cooldown-ms --timeout-ms --skip-probe --dry-run --help; runner arguments go after '--')`);
    return 2;
  }
  const disabledServers = (args.disable && args.disable.length > 0) ? args.disable : [TARGET_SERVER];
  const proxyMode = !!args.proxy;
  if (proxyMode && args.disable) {
    console.log('USAGE_ERROR: --proxy and --disable are mutually exclusive (proxy keeps servers enabled; disable quarantines them)');
    return 2;
  }
  if (args.paceMs > 0 && !proxyMode) {
    console.log('USAGE_ERROR: --pace-ms requires --proxy (request pacing lives in the dialect proxy)');
    return 2;
  }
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
  const proxyOrigin = `http://127.0.0.1:${args.proxyPort}`;
  const rewrite = rewriteBaseUrls(cfg, 20128, proxyOrigin);
  if (proxyMode) {
    if (rewrite.replaced.length === 0) {
      const providerIds = (cfg.provider && typeof cfg.provider === 'object') ? Object.keys(cfg.provider).join(', ') : '(none)';
      console.log(`PROVIDER_BASEURL_NOT_FOUND: no provider baseURL on port 20128 (providers: ${providerIds}) — aborting before any write.`);
      return 2;
    }
  } else {
    const check = applyToggleMany(cfg, disabledServers, false);
    if (!check.found) {
      console.log(`SERVER_NOT_FOUND: no mcp entry for ${check.missing.join(', ')} in ${configPath} — nothing toggled, aborting before any write.`);
      return 1;
    }
  }
  console.log(`CONFIG: ${configPath}`);
  if (proxyMode) {
    const providers = [...new Set(rewrite.replaced.map((r) => r.provider))].join(', ');
    console.log(`PROXY_MODE: provider baseURL :20128 -> ${proxyOrigin} (providers: ${providers}); all MCP servers stay enabled`);
  } else {
    console.log(`DISABLE_FOR_RUN: ${disabledServers.join(', ')} (bisect-identified negatable owners)`);
  }
  if (args.dryRun) {
    if (proxyMode) {
      console.log(`DRY_RUN: would rewrite ${rewrite.replaced.length} provider baseURL(s) to ${proxyOrigin}, start dialect proxy, probe, run:`);
    } else {
      console.log('DRY_RUN: would disable only those servers, probe, run:');
    }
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

  const backupPath = proxyMode ? `${configPath}.bak-dialect-proxy` : `${configPath}.bak-openrouter-toggle`;
  fs.copyFileSync(configPath, backupPath);
  const restore = () => {
    fs.writeFileSync(configPath, raw);
    return sha256(fs.readFileSync(configPath)) === originalHash;
  };

  let child = null;
  let proxyChild = null;
  const onSigint = () => {
    try { if (child) child.kill(); } catch { /* noop */ }
    try { if (proxyChild) proxyChild.kill(); } catch { /* noop */ }
    try { restore(); } catch { /* hash check in finally reports */ }
    console.log('\nINTERRUPTED: config restored before exit.');
    process.exit(130);
  };
  process.on('SIGINT', onSigint);

  const workspace = path.join(__dirname, '..', 'session-state', 'iso', 'probe-workspace');
  const logDir = path.join(os.homedir(), '.local', 'share', 'kilo', 'log');

  let exitCode = 0;
  try {
    if (proxyMode) {
      fs.writeFileSync(configPath, JSON.stringify(rewrite.cfg, null, 2) + '\n');
      for (const r of rewrite.replaced) console.log(`REWROTE provider=${r.provider} path=${r.path} :20128 -> :${args.proxyPort}`);
      const upstreamBase = args.upstream || rewrite.replaced[0].fromOrigin || 'http://127.0.0.1:20128';
      const proxyArgs = [path.join(__dirname, 'dialect-proxy.js'), '--port', String(args.proxyPort), '--upstream', upstreamBase];
      if (args.paceMs > 0) proxyArgs.push('--pace-ms', String(args.paceMs));
      proxyChild = spawn(process.execPath, proxyArgs, {
        cwd: path.join(__dirname, '..'),
        env: process.env,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const pump = (stream) => {
        let buf = '';
        stream.on('data', (d) => {
          buf += d;
          let i;
          while ((i = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, i);
            buf = buf.slice(i + 1);
            if (line.trim()) console.log(`PROXY_LOG: ${line}`);
          }
        });
      };
      pump(proxyChild.stdout);
      pump(proxyChild.stderr);
      await waitForPort(args.proxyPort);
      console.log(`PROXY_READY: dialect proxy on :${args.proxyPort} -> ${upstreamBase}${args.paceMs > 0 ? ` pace_ms=${args.paceMs}` : ''} (backup at ${backupPath})`);
    } else {
      const toggled = applyToggleMany(cfg, disabledServers, false).cfg;
      fs.writeFileSync(configPath, JSON.stringify(toggled, null, 2) + '\n');
      console.log(`TOGGLED: ${disabledServers.map((n) => `mcp.${n}.enabled=false`).join(' ')} (all other servers untouched; backup at ${backupPath})`);
    }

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
      const probeLabel = proxyMode ? 'proxy=on' : `disabled=[${disabledServers.join(',')}]`;
      console.log(`VERIFY_PROBE ${probeLabel} RESULT=${verdict} MATCH_SOURCE=${matchSource} session=${sessionID || 'unknown'} (exit=${res.exitCode}${res.killed ? ` killed=${String(res.killed).slice(0, 120)}` : ''})`);
      if (matchLines.length > 0) console.log(`  MATCH_LINE: ${summarizeMatch(matchLines[0])}`);
      if (verdict === 'IN') {
        if (proxyMode) {
          console.log('ABORT: negatable still present behind the dialect proxy — stripping did not apply (inspect PROXY_LOG STRIP lines above).');
          console.log('Combined run NOT started. Fallback: re-run with --disable zapier (quarantine mode).');
        } else {
          console.log('ABORT: negatable still present with the identified offenders disabled — the offender search is incomplete (more owners exist).');
          console.log(`Combined run NOT started. Next: node scripts/bisect-negatable-server.js --multi --known-offenders ${disabledServers.join(',')}`);
        }
        exitCode = 2;
      } else if (verdict === 'INCONCLUSIVE') {
        console.log('ABORT: verification probe inconclusive (quota cooldown/timeout). Combined run NOT started; config restored below.');
        console.log('Re-run this wrapper when the gemini route answers a clean file-body probe.');
        exitCode = 2;
      } else {
        console.log(proxyMode
          ? 'VERIFIED: schema clean behind dialect proxy (all servers enabled) — proceeding to combined run.'
          : 'VERIFIED: schema clean with offenders disabled — proceeding to combined run.');
      }
    } else {
      console.log('VERIFY_PROBE skipped (--skip-probe).');
    }

    if (exitCode === 0) {
      // Phase 4c retry loop: runner stdout is tee'd (captured for the
      // quota predicate, written through immediately); stderr is
      // inherited. Retries append --resume (runner degrades to a full
      // run, recorded as resume=miss, when no pinned artifacts landed).
      const maxAttempts = 1 + args.retryOnQuota;
      let attempt = 0;
      while (attempt < maxAttempts) {
        attempt++;
        const attemptArgs = attempt > 1 && !args.passthrough.includes('--resume')
          ? [...args.passthrough, '--resume']
          : args.passthrough;
        console.log(`RUNNING: node ${runnerPath} ${attemptArgs.join(' ')}`);
        child = spawn(process.execPath, [runnerPath, ...attemptArgs], {
          cwd: path.join(__dirname, '..'),
          env: process.env,
          stdio: ['ignore', 'pipe', 'inherit'],
        });
        let captured = '';
        child.stdout.on('data', (d) => { captured += d; process.stdout.write(d); });
        const code = await new Promise((resolve) => {
          child.on('error', () => resolve(1));
          child.on('close', (c) => resolve(c === null ? 1 : c));
        });
        console.log(`RUNNER_EXIT: ${code}`);
        child = null;
        exitCode = code === 0 ? 0 : 1;
        if (code === 0 || attempt >= maxAttempts) break;
        if (!isQuotaAttributed(parseRunnerResult(captured))) break;
        console.log(`QUOTA_RETRY attempt=${attempt + 1}/${maxAttempts} cooldown_ms=${args.cooldownMs} (in-band kiloStreamError on attempt ${attempt}; retry resumes at verification)`);
        await sleep(args.cooldownMs);
      }
    }
  } finally {
    process.removeListener('SIGINT', onSigint);
    if (proxyChild) {
      try { proxyChild.kill(); } catch { /* noop */ }
      console.log('PROXY_STOPPED');
      proxyChild = null;
    }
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
    console.error('If the config was mid-toggle, restore manually from the .bak-* copy beside it (.bak-openrouter-toggle or .bak-dialect-proxy).');
    process.exit(1);
  });
}

module.exports = { parseWrapperArgs, applyToggle, applyToggleMany, rewriteBaseUrls, waitForPort, parseRunnerResult, isQuotaAttributed, main, TARGET_SERVER };
