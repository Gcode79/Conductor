'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { classifyProbe, candidatesFromConfig, parseArgs, filterEvidenceLines, sessionIdFromEvents, snapshotLogDir, collectDeltaText, summarizeMatch } = require('../scripts/bisect-negatable-server.js');

describe('classifyProbe', () => {
  it('IN when negatable appears anywhere in log/events text', () => {
    assert.equal(classifyProbe({ text: '... Unknown name "negatable" at tools[0] ...', hasTextEvent: false, exitCode: 1 }), 'IN');
    assert.equal(classifyProbe({ text: '{"type":"error","message":"negatable"}', hasTextEvent: true, exitCode: 0 }), 'IN');
  });

  it('OUT when generation succeeded (text event or clean exit)', () => {
    assert.equal(classifyProbe({ text: '{"type":"text"}', hasTextEvent: true, exitCode: 0 }), 'OUT');
    assert.equal(classifyProbe({ text: '', hasTextEvent: false, exitCode: 0 }), 'OUT');
  });

  it('INCONCLUSIVE on cooldown/timeout/no-signal outcomes', () => {
    assert.equal(classifyProbe({ text: 'AI_APICallError: All credentials for model x are cooling down', hasTextEvent: false, exitCode: 1 }), 'INCONCLUSIVE');
    assert.equal(classifyProbe({ text: 'deadline 120000ms exceeded', hasTextEvent: false, exitCode: null }), 'INCONCLUSIVE');
    assert.equal(classifyProbe({ text: '', hasTextEvent: false, exitCode: 1 }), 'INCONCLUSIVE');
  });
});

describe('candidatesFromConfig', () => {
  it('returns enabled/unspecified servers in config order, skips disabled', () => {
    const cfg = {
      mcp: {
        alpha: { type: 'remote', url: 'https://example.invalid/a', enabled: true },
        beta: { type: 'remote', url: 'https://example.invalid/b', enabled: false },
        gamma: { type: 'local', command: ['node', 's.js'] },
        delta: 'not-an-object',
        epsilon: null,
      },
    };
    assert.deepEqual(candidatesFromConfig(cfg), ['alpha', 'gamma']);
    assert.deepEqual(candidatesFromConfig({}), []);
    assert.deepEqual(candidatesFromConfig(null), []);
  });
});

describe('filterEvidenceLines (anchored evidence)', () => {
  const startedAtISO = '2026-12-29T10:00:00.000Z';
  const line = (ts, ses, extra = '') => `timestamp=${ts} level=ERROR session.id=${ses} error="Unknown name negatable" ${extra}`;

  it('keeps negatable lines from this probe (fresh timestamp + session match)', () => {
    const hit = line('2026-12-29T10:00:05.000Z', 'ses_NEW');
    assert.deepEqual(filterEvidenceLines(hit, { startedAtISO, sessionID: 'ses_NEW' }), [hit]);
  });

  it('excludes historical sticky lines (old timestamp, other session)', () => {
    const old = line('2026-12-29T08:06:42.373Z', 'ses_OLD');
    const otherSessionNow = line('2026-12-29T10:00:05.000Z', 'ses_OTHER');
    const clean = 'timestamp=2026-12-29T10:00:04.000Z level=INFO session.id=ses_NEW message=ok';
    const text = [old, otherSessionNow, clean].join('\n');
    assert.deepEqual(filterEvidenceLines(text, { startedAtISO, sessionID: 'ses_NEW' }), []);
  });

  it('falls back to timestamp-only when sessionID is unknown', () => {
    const fresh = line('2026-12-29T10:00:05.000Z', 'ses_ANY');
    const old = line('2026-12-29T08:06:42.373Z', 'ses_ANY');
    assert.deepEqual(filterEvidenceLines(`${old}\n${fresh}`, { startedAtISO, sessionID: null }), [fresh]);
  });

  it('excludes negatable only as a hyphenated path segment (workspace dir false positive)', () => {
    // Session-created log line carrying the probe workspace path.
    const created = `timestamp=2026-12-29T10:00:05.000Z level=INFO message=created id=ses_NEW directory="C:\\\\repo\\\\session-state\\\\iso\\\\negatable-probe" slug=x`;
    assert.deepEqual(filterEvidenceLines(created, { startedAtISO, sessionID: 'ses_NEW' }), []);
    // Genuine evidence on the SAME line shape still counts.
    const genuine = `${created} error="Unknown name \\"negatable\\" at tools[0]"`;
    assert.deepEqual(filterEvidenceLines(genuine, { startedAtISO, sessionID: 'ses_NEW' }), [genuine]);
  });

  it('summarizeMatch windows around the keyword, not the line start', () => {
    const long = `${'x'.repeat(300)} Unknown name "negatable" at tools[0].function_declarations[352] ${'y'.repeat(300)}`;
    const s = summarizeMatch(long);
    assert.ok(s.includes('"negatable"'));
    assert.ok(s.startsWith('…'));
    assert.ok(s.length < 240);
  });

  it('ignores clean lines and empty text', () => {
    assert.deepEqual(filterEvidenceLines('', { startedAtISO, sessionID: 'ses_NEW' }), []);
    assert.deepEqual(filterEvidenceLines('no errors here', { startedAtISO, sessionID: 'ses_NEW' }), []);
  });
});

describe('sessionIdFromEvents', () => {
  it('extracts sessionID from top-level and part fields', () => {
    assert.equal(sessionIdFromEvents([{ type: 'step_start', sessionID: 'ses_A' }]), 'ses_A');
    assert.equal(sessionIdFromEvents([{ type: 'text', part: { sessionID: 'ses_B' } }]), 'ses_B');
    assert.equal(sessionIdFromEvents([{ type: 'step_finish' }]), null);
    assert.equal(sessionIdFromEvents([]), null);
    assert.equal(sessionIdFromEvents(null), null);
  });
});

describe('collectDeltaText', () => {
  it('returns only content appended since the snapshot', () => {
    const root = path.resolve(__dirname, '..', 'session-state', 'iso');
    fs.mkdirSync(root, { recursive: true });
    const dir = fs.mkdtempSync(path.join(root, 'delta-test-'));
    try {
      const file = path.join(dir, 'opencode.log');
      fs.writeFileSync(file, 'old negatable line\n');
      const snap = snapshotLogDir(dir);
      fs.appendFileSync(file, 'fresh line\n');
      const delta = collectDeltaText(snap, dir);
      assert.ok(delta.includes('fresh line'));
      assert.ok(!delta.includes('old negatable'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('parseArgs (bisect)', () => {
  it('parses --multi and --known-offenders csv', () => {
    const a = parseArgs(['--multi', '--known-offenders', 'openrouter, zapier']);
    assert.equal(a.multi, true);
    assert.deepEqual(a.knownOffenders, ['openrouter', 'zapier']);
    const b = parseArgs([]);
    assert.equal(b.multi, false);
    assert.deepEqual(b.knownOffenders, []);
  });
});
