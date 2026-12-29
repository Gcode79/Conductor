'use strict';

// diagnose-last-session.js — READ-ONLY tail diagnostic: print the last
// lines belonging to the most recent Kilo session in the newest log, so a
// stalled run (e.g. Slice-4 live run 1: deadline kill, no final text, no
// cooling signature) can be attributed from the log itself.
//
// Usage (operator machine, repo root):
//   node scripts/diagnose-last-session.js [--lines 30] [--log-dir <dir>]
// Prints the session id, line count, and the last N matching lines
// (truncated). Review before pasting back.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { newestKiloLog, readSince } = require('./bisect-negatable-server.js');

const TAIL_BYTES = 4 * 1024 * 1024;
const SESSION_RE = /session\.id=(ses_[A-Za-z0-9]+)/;

function lastSessionId(lines) {
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = String(lines[i]).match(SESSION_RE);
    if (m) return m[1];
  }
  return null;
}

function sessionLines(lines, sessionID) {
  if (!sessionID) return [];
  return lines.filter((l) => String(l).includes(sessionID));
}

function clip(line, max = 300) {
  const s = String(line).replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

function parseArgs(argv) {
  const args = { lines: 30, logDir: path.join(os.homedir(), '.local', 'share', 'kilo', 'log'), help: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--lines' && argv[i + 1]) args.lines = Math.max(1, Number(argv[++i]) || 30);
    else if (argv[i] === '--log-dir' && argv[i + 1]) args.logDir = argv[++i];
    else if (argv[i] === '--help' || argv[i] === '-h') args.help = true;
    else { console.error(`unknown argument: ${argv[i]}`); args.help = true; }
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('usage: node scripts/diagnose-last-session.js [--lines 30] [--log-dir <dir>]');
    return 0;
  }
  const file = newestKiloLog(args.logDir);
  console.log(`LOG_DIR: ${args.logDir}`);
  if (!file) {
    console.log('NO_LOG_FILES: nothing to scan.');
    return 0;
  }
  let size = 0;
  try { size = fs.statSync(file).size; } catch { /* readSince tolerates */ }
  const text = readSince(file, Math.max(0, size - TAIL_BYTES));
  const lines = text.split(/\r?\n/);
  console.log(`LOG_FILE: ${path.basename(file)} bytes=${size} tail_lines=${lines.length}`);
  const sessionID = lastSessionId(lines);
  if (!sessionID) {
    console.log('NO_SESSION_FOUND in tail; last 10 lines:');
    for (const l of lines.slice(-10)) if (l.trim()) console.log(clip(l));
    return 0;
  }
  const matched = sessionLines(lines, sessionID);
  console.log(`SESSION: ${sessionID} MATCHING_LINES: ${matched.length}`);
  console.log(`SHOWING_LAST: ${Math.min(args.lines, matched.length)}`);
  for (const l of matched.slice(-args.lines)) console.log(clip(l));
  console.log('NEXT: the final lines above show where the session stopped (stream error, loop step, or silence).');
  return 0;
}

if (require.main === module) {
  process.exit(main());
}

module.exports = { lastSessionId, sessionLines, clip };
