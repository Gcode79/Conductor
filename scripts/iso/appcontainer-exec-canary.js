'use strict';

// BOUNDED, REVERSIBLE, NON-ELEVATED AppContainer EXECUTION canary.
//
// NOT YET RUN. Requires explicit operator approval (--approved).
//
// Unlike the lifecycle probe, this launches a child process INSIDE the container
// and measures network egress, with an outside-container control so a denial is
// only meaningful if the network works outside.
//
// Side effects: creates one timestamped profile, deletes it in a finally block.
// No module installed (Add-Type is in-memory). No firewall rule created by this
// script; CreateAppContainerProfile may register a profile firewall entry which
// DeleteAppContainerProfile removes.

const { spawnSync } = require('node:child_process');
const path = require('node:path');

if (!process.argv.includes('--approved')) {
  console.error('refusing: pass --approved to run. This creates, executes inside, and deletes one AppContainer profile.');
  process.exit(2);
}

const ps = path.join(__dirname, 'appcontainer-exec-canary.ps1');
const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ps], {
  encoding: 'utf8',
  timeout: 180000
});
process.stdout.write(r.stdout || '');
process.stderr.write(r.stderr || '');
process.exit(r.status === null ? 1 : r.status);
