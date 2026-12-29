'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { classifyProbe, candidatesFromConfig, parseArgs } = require('../scripts/bisect-negatable-server.js');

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
