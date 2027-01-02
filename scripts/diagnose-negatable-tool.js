'use strict';

// diagnose-negatable-tool.js — READ-ONLY diagnostic for the retry10 schema
// blocker: Gemini rejects tools[0].function_declarations[352] with
// 'Unknown name "negatable"' (see docs/WINDOWS-KILO-TESTING.md, retry10).
//
// What it does (prints only, never writes, never prints config secrets):
//   1. Scans the newest Kilo log files for lines containing "negatable"
//      and prints them FULL (the runner diagnostics cap at 300 chars).
//   2. Prints other lines from the same session id (tool-loading context).
//   3. Lists MCP server NAMES from ~/.config/kilo/kilo.jsonc (names only).
//
// Usage (operator machine, repo root):
//   node scripts/diagnose-negatable-tool.js
//   node scripts/diagnose-negatable-tool.js --log-dir <dir> --config <kilo.jsonc>
//
// Paste the output back; the owning tool/server identification from it
// drives the targeted schema patch (backup + strip + verify).

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TAIL_BYTES = 8 * 1024 * 1024;
const MAX_LINE_PRINT = 4000;

function parseArgs(argv) {
  const args = {
    logDir: path.join(os.homedir(), '.local', 'share', 'kilo', 'log'),
    config: path.join(os.homedir(), '.config', 'kilo', 'kilo.jsonc'),
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--log-dir' && argv[i + 1]) args.logDir = argv[++i];
    else if (argv[i] === '--config' && argv[i + 1]) args.config = argv[++i];
    else if (argv[i] === '--help' || argv[i] === '-h') args.help = true;
    else { console.error(`unknown argument: ${argv[i]}`); args.help = true; }
  }
  return args;
}

function readTail(file, maxBytes) {
  const stat = fs.statSync(file);
  const start = Math.max(0, stat.size - maxBytes);
  const len = stat.size - start;
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, start);
    const text = buf.toString('utf8');
    // Drop a partial first line when we sliced mid-file.
    return start > 0 ? text.slice(text.indexOf('\n') + 1) : text;
  } finally {
    fs.closeSync(fd);
  }
}

function newestLogFiles(logDir, limit = 5) {
  let entries;
  try {
    entries = fs.readdirSync(logDir).filter((n) => /\.log$/.test(n));
  } catch {
    return [];
  }
  return entries
    .map((name) => {
      const full = path.join(logDir, name);
      try { return { full, mtimeMs: fs.statSync(full).mtimeMs }; }
      catch { return null; }
    })
    .filter(Boolean)
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, limit)
    .map((e) => e.full);
}

function truncate(line) {
  return line.length > MAX_LINE_PRINT ? `${line.slice(0, MAX_LINE_PRINT)}…[truncated]` : line;
}

// Minimal JSONC tolerance for name extraction only: strip // and /* */
// comments outside strings, then trailing commas. Diagnostic-grade, not a
// general parser; failures fall back to a manual hint.
function stripJsonc(text) {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1] || '';
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; out += ch; continue; }
    if (ch === '/' && next === '/') { while (i < text.length && text[i] !== '\n') i++; out += '\n'; continue; }
    if (ch === '/' && next === '*') { i += 2; while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++; i++; continue; }
    out += ch;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

function listMcpServerNames(configPath) {
  let raw;
  try {
    raw = fs.readFileSync(configPath, 'utf8');
  } catch {
    return { names: null, note: `config not readable at ${configPath}` };
  }
  try {
    const cfg = JSON.parse(stripJsonc(raw));
    const mcp = cfg && cfg.mcp;
    if (!mcp) return { names: [], note: 'no top-level "mcp" key in config' };
    if (Array.isArray(mcp)) return { names: mcp.map((s) => String((s && s.name) || '(unnamed)')) };
    return { names: Object.keys(mcp) };
  } catch (e) {
    return { names: null, note: `config parse failed (${e.message}); open the mcp section manually` };
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('usage: node scripts/diagnose-negatable-tool.js [--log-dir <dir>] [--config <kilo.jsonc>]');
    return 0;
  }

  const files = newestLogFiles(args.logDir);
  console.log(`LOG_DIR: ${args.logDir}`);
  console.log(`LOG_FILES_SCANNED: ${files.length}`);
  if (files.length === 0) {
    console.log('NO_LOG_FILES: nothing to scan (check --log-dir; real-home logs live under ~/.local/share/kilo/log)');
  }

  let matchCount = 0;
  let sessionContext = [];
  for (const file of files) {
    let lines;
    try {
      lines = readTail(file, TAIL_BYTES).split(/\r?\n/);
    } catch {
      continue;
    }
    const hits = [];
    lines.forEach((line, idx) => { if (line.includes('negatable')) hits.push(idx); });
    if (hits.length === 0) continue;
    matchCount += hits.length;
    console.log(`\nFILE: ${path.basename(file)} NEGATABLE_LINES=${hits.length}`);
    for (const idx of hits.slice(-3)) {
      console.log(`LINE ${idx + 1}: ${truncate(lines[idx])}`);
      const m = lines[idx].match(/ses_[A-Za-z0-9]+/);
      if (m && sessionContext.length === 0) {
        const sid = m[0];
        sessionContext = lines
          .filter((l) => l.includes(sid) && !l.includes('negatable'))
          .slice(0, 20)
          .map((l) => truncate(l));
        console.log(`SESSION_ID: ${sid}`);
      }
    }
  }
  console.log(`\nNEGATABLE_MATCHES_TOTAL: ${matchCount}`);
  if (sessionContext.length > 0) {
    console.log('\nSESSION_CONTEXT_LINES (same session, non-negatable):');
    for (const l of sessionContext) console.log(l);
  }

  const { names, note } = listMcpServerNames(args.config);
  console.log(`\nCONFIG: ${args.config}`);
  if (names) console.log(`MCP_SERVERS (${names.length}): ${names.join(', ')}`);
  else console.log(`MCP_SERVERS: unavailable — ${note}`);
  console.log('\nNEXT: identify declaration 352 owner from the full line / session lines');
  console.log('above (or omniroute UI request inspector ~08:06:42Z), then patch that');
  console.log('tool schema (strip "negatable") before retry11. Do not print/send config');
  console.log('env values or tokens - server names + tool name are sufficient.');
  return 0;
}

if (require.main === module) {
  process.exit(main());
}

module.exports = { newestLogFiles, stripJsonc, listMcpServerNames };
