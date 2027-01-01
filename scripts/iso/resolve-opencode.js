'use strict';

// Resolve the `opencode` binary WITHOUT shell:true (2026-12-31 audit).
//
// shell:true on Windows searches the current directory BEFORE PATH —
// with cwd set to a trial workspace, a stray `opencode.cmd` dropped in
// the workspace would shadow the real binary. It also joins argv
// unquoted. Instead: scan PATH explicitly (skipping cwd-relative
// entries), prefer a native .exe, and only for a lone .cmd shim fall
// back to an explicit `cmd.exe /d /s /c <abs-path>` argv invocation
// (Node refuses to spawn .cmd directly since the CVE-2024-27980
// hardening). Callers with untrusted argv must validate first —
// opencode-transport already regex-validates the model id and keeps
// task text in PROMPT.md, never on the command line.

const fs = require('node:fs');
const path = require('node:path');

function resolveOpencodeBinary({ env = process.env, platform = process.platform, existsSync = fs.existsSync, cwd = process.cwd() } = {}) {
  const names = platform === 'win32' ? ['opencode.exe', 'opencode.cmd', 'opencode'] : ['opencode', 'opencode.exe'];
  const dirs = String(env.PATH || env.Path || '')
    .split(path.delimiter)
    .filter(Boolean)
    .filter((d) => d !== '.' && path.resolve(d) !== path.resolve(cwd));
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = path.join(dir, name);
      try {
        if (existsSync(candidate)) return candidate;
      } catch { /* keep scanning */ }
    }
  }
  return 'opencode';
}

// Returns { command, args } ready for spawn/spawnSync with shell:false.
function opencodeCommand(args, opts = {}) {
  const resolved = resolveOpencodeBinary(opts);
  const platform = opts.platform || process.platform;
  if (platform === 'win32' && /\.cmd$/i.test(resolved)) {
    return { command: 'cmd.exe', args: ['/d', '/s', '/c', resolved, ...args] };
  }
  return { command: resolved, args: [...args] };
}

module.exports = { resolveOpencodeBinary, opencodeCommand };
