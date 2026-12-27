'use strict';

// Probe runner: the only place that spawns the observation probe.
//
// Kept outside src/harness because the harness containment rule forbids
// child_process there. The provider validates and authenticates; this runner
// executes, with a fixed executable, a fixed argument vector, no shell, and a
// hard timeout.

const path = require('node:path');
const { spawnSync } = require('node:child_process');

const DEFAULT_TIMEOUT_MS = 20000;

function defaultPowershellPath() {
  const root = process.env.SystemRoot || 'C:\\Windows';
  return path.win32.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}

function createProbeRunner(options = {}) {
  const powershellPath = options.powershellPath || defaultPowershellPath();
  const maxBuffer = Number.isSafeInteger(options.maxBuffer) && options.maxBuffer > 0
    ? Math.min(options.maxBuffer, 8 * 1024 * 1024) : 8 * 1024 * 1024;
  const spawnImpl = options.spawnImpl || spawnSync;
  const parentEnv = options.parentEnv || process.env;
  const env = {};
  const allowed = new Set(['SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE', 'TEMP', 'TMP']);
  for (const [name, value] of Object.entries(parentEnv)) {
    if (allowed.has(name.toUpperCase()) && typeof value === 'string') env[name] = value;
  }

  return function runProbe({ args, timeoutMs }) {
    const timeout = timeoutMs === undefined ? DEFAULT_TIMEOUT_MS : timeoutMs;
    if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > DEFAULT_TIMEOUT_MS) {
      throw Object.assign(new Error('invalid probe timeout'), { code: 'PROBE_TIMEOUT_INVALID' });
    }
    return spawnImpl(powershellPath, args, {
      timeout,
      env: { ...env },
      shell: false,
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer
    });
  };
}

module.exports = { createProbeRunner, defaultPowershellPath, DEFAULT_TIMEOUT_MS };
