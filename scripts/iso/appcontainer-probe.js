'use strict';

// BOUNDED, REVERSIBLE, NON-ELEVATED AppContainer feasibility probe.
//
// NOT YET RUN. Requires explicit operator approval before execution, because it
// creates one persistent AppContainer profile and then deletes it.
//
// What it does:
//   1. CreateAppContainerProfile('conductor.probe.<timestamp>')  -> creates profile
//   2. DeriveAppContainerSidFromAppContainerName(...)            -> confirms SID
//   3. GetAppContainerFolderPath(...)                            -> confirms storage
//   4. DeleteAppContainerProfile(...)                            -> removes profile
//   5. Re-derive and confirm the profile is gone
//
// Reversibility: DeleteAppContainerProfile removes the registry key and the
// per-user storage folder. The name is timestamped so it can never collide with
// a real profile, and step 5 proves removal.
//
// No module is installed: Add-Type compiles in memory only.
// No firewall rule is created by this script. Note that CreateAppContainerProfile
// itself may register a firewall entry for the profile SID; DeleteAppContainerProfile
// removes it. That is the one side effect to approve.

const { spawnSync } = require('node:child_process');
const path = require('node:path');

const APPROVED = process.argv.includes('--approved');
if (!APPROVED) {
  console.error('refusing: pass --approved to run. This creates and deletes one AppContainer profile.');
  process.exit(2);
}

const ps = path.join(__dirname, 'appcontainer-probe.ps1');
const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ps], {
  encoding: 'utf8',
  timeout: 120000
});
process.stdout.write(r.stdout || '');
process.stderr.write(r.stderr || '');
process.exit(r.status === null ? 1 : r.status);
