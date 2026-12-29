'use strict';

// doctor.js — local preflight for provider-dialect schema compatibility.
//
// Enumerates every enabled MCP server's tools (stdio spawn for local
// servers, streamable-HTTP POST for remote ones — the same machinery as
// scripts/find-negatable-owner.js) and validates each tool's inputSchema
// against the target provider dialect (src/core/schema-dialect.js).
// Servers whose schemas carry extension keys the dialect rejects (the
// zapier `negatable` class) are named with tool + schema path so they
// can be quarantined (enabled=false, or the combined-run wrapper's
// --disable) before a live run burns a deadline on a 400.
//
// Honest limits: servers behind Kilo-managed OAuth return 401 to direct
// enumeration and are reported AUTH_REQUIRED (unverified), never clean.
// Standard-JSON-Schema keys outside the dialect allowlist are reported
// as risks (the Kilo conversion may handle them), not violations.
// Output contains server/tool names and schema paths only — env values,
// headers, and URLs are used internally and never printed.
//
// Usage (operator machine, repo root):
//   node scripts/doctor.js [--config <kilo.jsonc>] [--dialect gemini]
//                          [--timeout-ms <ms>] [--json]
// Exit codes: 0 = no dialect violations (risks/unverified may exist),
//             1 = violations found, 2 = config/usage error.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  classifyServer, listToolsStdio, listToolsRemote, loadMcpSection,
} = require('./find-negatable-owner.js');
const { validateSchemaDialect } = require('../src/core/schema-dialect.js');

const DEFAULT_TIMEOUT_MS = 60000;
const MAX_VIOLATIONS_PRINTED_PER_SERVER = 5;

// ---------------------------------------------------------------------------
// Pure helpers (unit-tested)
// ---------------------------------------------------------------------------

function analyzeTools(serverName, tools) {
  const violations = [];
  let riskCount = 0;
  (tools || []).forEach((tool, index) => {
    const findings = validateSchemaDialect(tool && tool.inputSchema);
    for (const f of findings) {
      if (f.severity === 'violation') {
        violations.push({ server: serverName, tool: (tool && tool.name) || '(unnamed)', index, path: f.path, key: f.key });
      } else {
        riskCount++;
      }
    }
  });
  return { violations, riskCount };
}

function summarizeReport(servers) {
  const summary = {
    configured: servers.length,
    enumerated: 0,
    clean: 0,
    violating: 0,
    authRequired: 0,
    errors: 0,
    disabled: 0,
    unknown: 0,
    totalTools: 0,
    totalViolations: 0,
    totalRisks: 0,
  };
  for (const s of servers) {
    summary.totalTools += s.toolCount || 0;
    summary.totalViolations += (s.violations || []).length;
    summary.totalRisks += s.riskCount || 0;
    if (s.status === 'clean') { summary.enumerated++; summary.clean++; }
    else if (s.status === 'violations') { summary.enumerated++; summary.violating++; }
    else if (s.status === 'auth-required') summary.authRequired++;
    else if (s.status === 'error') summary.errors++;
    else if (s.status === 'disabled') summary.disabled++;
    else if (s.status === 'unknown') summary.unknown++;
  }
  return summary;
}

function exitCodeFor(report) {
  return report.summary.totalViolations > 0 ? 1 : 0;
}

function renderText(report) {
  const lines = [];
  lines.push(`DOCTOR dialect=${report.dialect} config=${report.configPath}`);
  for (const s of report.servers) {
    if (s.status === 'disabled') { lines.push(`SERVER ${s.name} KIND ${s.kind} STATUS disabled SKIPPED`); continue; }
    if (s.status === 'unknown') { lines.push(`SERVER ${s.name} KIND unknown STATUS unknown ERROR no url/command recognized`); continue; }
    if (s.status === 'auth-required') { lines.push(`SERVER ${s.name} KIND ${s.kind} STATUS auth-required UNVERIFIED (direct enumeration denied; Kilo holds the OAuth token)`); continue; }
    if (s.status === 'error') { lines.push(`SERVER ${s.name} KIND ${s.kind} STATUS error ERROR ${s.error}`); continue; }
    // clean | violations
    lines.push(`SERVER ${s.name} KIND ${s.kind} TOOLS ${s.toolCount} STATUS ${s.status} VIOLATIONS ${s.violations.length} RISKS ${s.riskCount}`);
    for (const v of s.violations.slice(0, MAX_VIOLATIONS_PRINTED_PER_SERVER)) {
      lines.push(`VIOLATION server=${v.server} tool=${v.tool} path=${v.path} key=${v.key}`);
    }
    if (s.violations.length > MAX_VIOLATIONS_PRINTED_PER_SERVER) {
      lines.push(`VIOLATIONS_MORE server=${s.name} count=${s.violations.length - MAX_VIOLATIONS_PRINTED_PER_SERVER}`);
    }
  }
  const sum = report.summary;
  lines.push(`DOCTOR_SUMMARY servers=${sum.configured} enumerated=${sum.enumerated} clean=${sum.clean} violating=${sum.violating} authRequired=${sum.authRequired} errors=${sum.errors} disabled=${sum.disabled} totalTools=${sum.totalTools} totalViolations=${sum.totalViolations} totalRisks=${sum.totalRisks}`);
  const violatingNames = report.servers.filter((s) => s.status === 'violations').map((s) => s.name);
  if (violatingNames.length > 0) {
    lines.push(`RECOMMENDATION: quarantine for gemini runs: --disable ${violatingNames.join(',')} (scripts/run-combined-without-openrouter.js)`);
  }
  const unverified = report.servers.filter((s) => s.status === 'auth-required' || s.status === 'error').map((s) => s.name);
  if (unverified.length > 0) {
    lines.push(`UNVERIFIED: ${unverified.join(', ')} — not proven clean; if a dialect 400 is suspected, identify the owner via scripts/bisect-negatable-server.js --multi`);
  }
  if (sum.totalViolations === 0 && unverified.length === 0) {
    lines.push('RESULT: no dialect violations found in enumerable tool surface.');
  }
  return lines.join('\n');
}

function parseArgs(argv) {
  const args = { config: null, dialect: 'gemini', timeoutMs: DEFAULT_TIMEOUT_MS, json: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--config' && argv[i + 1]) args.config = argv[++i];
    else if (argv[i] === '--dialect' && argv[i + 1]) args.dialect = argv[++i];
    else if (argv[i] === '--timeout-ms' && argv[i + 1]) args.timeoutMs = Number(argv[++i]) || DEFAULT_TIMEOUT_MS;
    else if (argv[i] === '--json') args.json = true;
    else if (argv[i] === '--help' || argv[i] === '-h') args.help = true;
    else { console.error(`unknown argument: ${argv[i]}`); args.help = true; }
  }
  return args;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function shortError(err) {
  return String((err && err.message) || err).replace(/\s+/g, ' ').slice(0, 200);
}

function isAuthError(err) {
  const msg = shortError(err);
  return /\b401\b|\b403\b|unauthorized|forbidden/i.test(msg);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('usage: node scripts/doctor.js [--config <kilo.jsonc>] [--dialect gemini] [--timeout-ms <ms>] [--json]');
    return 0;
  }
  if (args.dialect !== 'gemini') {
    console.log(`UNSUPPORTED_DIALECT: ${args.dialect} (only gemini is implemented)`);
    return 2;
  }
  const configPath = args.config
    || [path.join(os.homedir(), '.config', 'kilo', 'kilo.jsonc'), path.join(os.homedir(), '.kilo', 'kilo.jsonc')].find((p) => fs.existsSync(p))
    || path.join(os.homedir(), '.config', 'kilo', 'kilo.jsonc');

  let mcp;
  try {
    mcp = loadMcpSection(configPath);
  } catch (err) {
    console.log(`CONFIG_UNREADABLE: ${configPath} (${shortError(err)})`);
    return 2;
  }

  const servers = [];
  for (const name of Object.keys(mcp)) {
    const entry = mcp[name];
    const kind = classifyServer(entry);
    if (kind === 'disabled') { servers.push({ name, kind, status: 'disabled', toolCount: 0, violations: [], riskCount: 0 }); continue; }
    if (kind === 'unknown') { servers.push({ name, kind, status: 'unknown', toolCount: 0, violations: [], riskCount: 0 }); continue; }
    if (!args.json) console.log(`QUERYING ${name} (${kind}) ...`);
    try {
      const tools = kind === 'remote' ? await listToolsRemote(entry, args.timeoutMs) : await listToolsStdio(entry, args.timeoutMs);
      const { violations, riskCount } = analyzeTools(name, tools);
      servers.push({ name, kind, status: violations.length > 0 ? 'violations' : 'clean', toolCount: tools.length, violations, riskCount });
    } catch (err) {
      servers.push({
        name, kind,
        status: isAuthError(err) ? 'auth-required' : 'error',
        toolCount: 0, violations: [], riskCount: 0, error: shortError(err),
      });
    }
  }

  const report = { dialect: args.dialect, configPath, servers, summary: summarizeReport(servers) };
  if (args.json) console.log(JSON.stringify(report, null, 2));
  else console.log(renderText(report));
  return exitCodeFor(report);
}

if (require.main === module) {
  main().then((code) => process.exit(code)).catch((err) => {
    console.error(`fatal: ${shortError(err)}`);
    process.exit(2);
  });
}

module.exports = { parseArgs, analyzeTools, summarizeReport, exitCodeFor, renderText, main };
