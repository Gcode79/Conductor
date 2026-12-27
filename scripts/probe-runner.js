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
  return path.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}

function createProbeRunner(options = {}) {
  const powershellPath = options.powershellPath || defaultPowershellPath();
  const maxBuffer = Number.isFinite(options.maxBuffer) ? options.maxBuffer : 8 * 1024 * 1024;

  return function runProbe({ args, timeoutMs }) {
    return spawnSync(powershellPath, args, {
      timeout: Number.isFinite(timeoutMs) ? timeoutMs : DEFAULT_TIMEOUT_MS,
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer
    });
  };
}

module.exports = { createProbeRunner, defaultPowershellPath, DEFAULT_TIMEOUT_MS };
