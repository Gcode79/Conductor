'use strict';

// Diagnostics hardening: a quota-hung comparison run presents as zero
// events with errors: [] (Kilo retries silently upstream). The runner now
// attaches the latest Kilo stream-error / AI_APICallError log line to its
// JSON diagnostics, resolved from the run home's
// ~/.local/share/kilo/log. Best-effort: absence or failure yields null
// and never changes the verdict. Fixture log dirs only; no Kilo binary
// is spawned and no provider is contacted.

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  collectDiagnostics,
  latestKiloStreamError,
  resolveKiloLogDir
} = require('../scripts/iso/conductor-only-run');

const LOG_DIR = path.join(__dirname, '..', 'session-state', 'iso', 'kilo-log-test', 'log');
const HOME_DIR = path.join(__dirname, '..', 'session-state', 'iso', 'kilo-log-test');

function writeLog(name, body, mtimeMs) {
  const file = path.join(LOG_DIR, name);
  fs.writeFileSync(file, body);
  if (mtimeMs) fs.utimesSync(file, new Date(mtimeMs), new Date(mtimeMs));
  return file;
}

describe('latestKiloStreamError', () => {
  beforeEach(() => {
    fs.rmSync(HOME_DIR, { recursive: true, force: true });
    fs.mkdirSync(LOG_DIR, { recursive: true });
  });
  afterEach(() => fs.rmSync(HOME_DIR, { recursive: true, force: true }));

  it('returns the last matching line from the newest log file', () => {
    writeLog('kilo-older.log', 'INFO ok\nERROR stream error: socket hang up\nINFO later\n', 1000000);
    writeLog('kilo-newer.log', 'INFO start\nWARN retrying\nINFO done\n', 2000000);
    // Newest file has no match; falls back to the older file's line.
    const hit = latestKiloStreamError(LOG_DIR);
    assert.equal(hit.file, 'kilo-older.log');
    assert.match(hit.line, /stream error/);
  });

  it('prefers the newest matching line (AI_APICallError cooldown signature)', () => {
    writeLog('kilo-run.log', [
      'INFO start',
      'ERROR stream error: first failure',
      'INFO retry 1',
      'ERROR AI_APICallError: All credentials for model gemini-3.1-flash-lite are cooling down',
      'INFO retry 2'
    ].join('\n') + '\n', 3000000);
    const hit = latestKiloStreamError(LOG_DIR);
    assert.equal(hit.file, 'kilo-run.log');
    assert.match(hit.line, /AI_APICallError: All credentials .* cooling down/);
  });

  it('truncates long lines and tolerates CRLF', () => {
    const long = `ERROR stream error: ${'x'.repeat(500)}`;
    writeLog('kilo-crlf.log', `INFO start\r\n${long}\r\nINFO end\r\n`, 4000000);
    const hit = latestKiloStreamError(LOG_DIR);
    assert.equal(hit.line.length, 300);
    assert.ok(!hit.line.includes('\r'));
  });

  it('null when no matching line, dir missing, or dir empty', () => {
    writeLog('kilo-clean.log', 'INFO all good\nWARN nothing to see\n', 5000000);
    assert.equal(latestKiloStreamError(LOG_DIR), null);
    assert.equal(latestKiloStreamError(path.join(HOME_DIR, 'nope')), null);
    assert.equal(latestKiloStreamError(null), null);
  });
});

describe('resolveKiloLogDir', () => {
  it('run home wins, then USERPROFILE, then HOME; null without any home', () => {
    assert.equal(
      resolveKiloLogDir('/scratch/home', { USERPROFILE: '/u', HOME: '/h' }),
      path.join('/scratch/home', '.local', 'share', 'kilo', 'log')
    );
    assert.equal(
      resolveKiloLogDir(null, { USERPROFILE: '/u', HOME: '/h' }),
      path.join('/u', '.local', 'share', 'kilo', 'log')
    );
    assert.equal(
      resolveKiloLogDir(null, { HOME: '/h' }),
      path.join('/h', '.local', 'share', 'kilo', 'log')
    );
    assert.equal(resolveKiloLogDir(null, {}), null);
  });
});

describe('collectDiagnostics kiloStreamError wiring', () => {
  beforeEach(() => {
    fs.rmSync(HOME_DIR, { recursive: true, force: true });
    fs.mkdirSync(LOG_DIR, { recursive: true });
  });
  afterEach(() => fs.rmSync(HOME_DIR, { recursive: true, force: true }));

  it('attaches the stream-error line when a log dir is supplied', () => {
    writeLog('kilo-run.log', 'ERROR stream error: credentials cooling\n', 6000000);
    const d = collectDiagnostics([{ type: 'step_start' }], { kiloLogDir: LOG_DIR });
    assert.equal(d.kiloStreamError.file, 'kilo-run.log');
    assert.match(d.kiloStreamError.line, /credentials cooling/);
  });

  it('defaults to null without a log dir (back-compatible shape)', () => {
    const d = collectDiagnostics([{ type: 'step_start' }]);
    assert.equal(d.kiloStreamError, null);
    assert.deepEqual(d.eventTypes, { step_start: 1 });
  });

  it('domain-benchmark runner wires kiloLogDir into collectDiagnostics (regression: Slice-4 run 1 reported null amid an active cooling loop)', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'iso', 'domain-benchmark-run.js'), 'utf8');
    assert.match(src, /collectDiagnostics\(events,\s*\{[^}]*kiloLogDir:\s*resolveKiloLogDir\((envHome)?\)/);
  });
});
