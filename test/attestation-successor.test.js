'use strict';

// Static controls for the attestation successor script (Kilo F-03).
//
// The script is parsed by the PowerShell language parser and inspected as text.
// It is never executed, no task is registered and no privilege is elevated.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const HISTORICAL = path.join(ROOT, 'scripts/iso/ops-probe-run.ps1');
const SUCCESSOR = path.join(ROOT, 'scripts/iso/ops-probe-run-v2.ps1');

const source = fs.readFileSync(SUCCESSOR, 'utf8');

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

test('successor: the historical orchestrator bytes are preserved', () => {
  assert.equal(
    sha256(HISTORICAL),
    '28cf14a7640cd731be9fa96afd530d1e98dea23896d5e2fe4c1f31b7ed093bea'
  );
});

test('successor: parses without syntax errors', () => {
  const script = [
    '$ErrorActionPreference = "Stop"',
    `$tokens = $null; $errors = $null`,
    `[System.Management.Automation.Language.Parser]::ParseFile('${SUCCESSOR.replace(/'/g, "''")}', [ref]$tokens, [ref]$errors) | Out-Null`,
    'if ($errors.Count -gt 0) { $errors | ForEach-Object { Write-Output $_.Message }; exit 1 }',
    'Write-Output "PARSE_OK"'
  ].join('\n');
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    encoding: 'utf8',
    timeout: 60000
  });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /PARSE_OK/);
});

test('successor: declares a Windows-enforced execution limit', () => {
  assert.match(source, /New-ScheduledTaskSettingsSet[^\n]*-ExecutionTimeLimit/);
});

test('successor: never registers a task with -Force', () => {
  const register = source.split('\n').filter((l) => l.includes('Register-ScheduledTask'));
  assert.ok(register.length > 0);
  for (const line of register) assert.ok(!line.includes('-Force'), line);
});

test('successor: stops, unregisters and kills the process tree', () => {
  assert.match(source, /Stop-ScheduledTask/);
  assert.match(source, /Unregister-ScheduledTask/);
  assert.match(source, /taskkill\.exe \/T \/F \/PID/);
});

test('successor: refuses when the evidence directory cannot be protected', () => {
  assert.match(source, /EVIDENCE_NOT_PROTECTED/);
  assert.match(source, /Assert-DirProtected/);
  assert.match(source, /AreAccessRulesProtected/);
});

test('successor: refuses an evidence root inside the temporary workspace', () => {
  assert.match(source, /EVIDENCE_INSIDE_TEMP/);
  assert.match(source, /EVIDENCE_ROOT_NOT_ABSOLUTE/);
});

test('successor: binds run, payload, source and evidence digests', () => {
  assert.match(source, /BIND_RUN_MISMATCH/);
  assert.match(source, /binding\.json/);
  assert.match(source, /payloadSha256/);
  assert.match(source, /sourceSha256/);
  assert.match(source, /evidenceSha256/);
});

test('successor: rejects a replayed or expired request', () => {
  assert.match(source, /REQUEST_EXPIRED/);
  assert.match(source, /REQUEST_ARM_REPLAY/);
});

test('successor: bounds both timeouts under the ceiling', () => {
  assert.match(source, /TIMEOUT_EXCEEDS_CEILING/);
  assert.match(source, /TIMEOUT_NOT_INDEPENDENT/);
  assert.match(source, /CeilingSeconds = 300/);
});

test('successor: runs the task at Limited run level', () => {
  assert.match(source, /-RunLevel Limited/);
  assert.match(source, /NT AUTHORITY\\LOCAL SERVICE/);
});

test('successor: carries a nonce so task names cannot collide', () => {
  assert.match(source, /TASK_NAME_INVALID/);
  assert.match(source, /\$nonce/);
});

test('successor: reports retained evidence separately from residue', () => {
  assert.match(source, /cleanup residue=/);
  assert.match(source, /retained evidence=/);
});

test('successor: never mints a key or writes to the trust store', () => {
  assert.ok(!/New-SelfSignedCertificate|Export-PfxCertificate|Set-Acl[^\n]*AnchorDir/.test(source));
  assert.ok(!/Set-Content[^\n]*AnchorDir/.test(source));
});
