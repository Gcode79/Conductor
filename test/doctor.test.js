'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { parseArgs, analyzeTools, summarizeReport, exitCodeFor, renderText } = require('../scripts/doctor.js');

describe('doctor analyzeTools', () => {
  it('separates violations from risks per tool with server/tool attribution', () => {
    const tools = [
      { name: 'clean_tool', inputSchema: { type: 'object', properties: { q: { type: 'string' } } } },
      { name: 'dirty_tool', inputSchema: { type: 'object', properties: { limit: { type: 'integer', negatable: true }, free: { type: 'object', additionalProperties: true } } } },
    ];
    const { violations, riskCount } = analyzeTools('zapier', tools);
    assert.equal(violations.length, 1);
    assert.equal(violations[0].server, 'zapier');
    assert.equal(violations[0].tool, 'dirty_tool');
    assert.equal(violations[0].index, 1);
    assert.equal(violations[0].path, 'inputSchema.properties.limit.negatable');
    assert.equal(violations[0].key, 'negatable');
    assert.equal(riskCount, 1);
  });

  it('handles missing schemas and unnamed tools', () => {
    const { violations, riskCount } = analyzeTools('srv', [{ inputSchema: null }, null]);
    assert.deepEqual(violations, []);
    assert.equal(riskCount, 0);
  });
});

describe('doctor report summary + exit code', () => {
  const servers = [
    { name: 'clean-srv', kind: 'remote', status: 'clean', toolCount: 3, violations: [], riskCount: 1 },
    { name: 'dirty-srv', kind: 'remote', status: 'violations', toolCount: 5, violations: [{ server: 'dirty-srv', tool: 't', index: 0, path: 'inputSchema.properties.x.negatable', key: 'negatable' }], riskCount: 0 },
    { name: 'auth-srv', kind: 'remote', status: 'auth-required', toolCount: 0, violations: [], riskCount: 0 },
    { name: 'off-srv', kind: 'local', status: 'disabled', toolCount: 0, violations: [], riskCount: 0 },
  ];

  it('summarizes counts across statuses', () => {
    const s = summarizeReport(servers);
    assert.equal(s.configured, 4);
    assert.equal(s.enumerated, 2);
    assert.equal(s.clean, 1);
    assert.equal(s.violating, 1);
    assert.equal(s.authRequired, 1);
    assert.equal(s.disabled, 1);
    assert.equal(s.totalTools, 8);
    assert.equal(s.totalViolations, 1);
    assert.equal(s.totalRisks, 1);
  });

  it('exit code 1 only when violations exist', () => {
    assert.equal(exitCodeFor({ summary: summarizeReport(servers) }), 1);
    const cleanOnly = [{ name: 'a', kind: 'remote', status: 'clean', toolCount: 1, violations: [], riskCount: 2 }];
    assert.equal(exitCodeFor({ summary: summarizeReport(cleanOnly) }), 0);
  });

  it('renders violation lines, recommendation, and unverified note (names only)', () => {
    const report = { dialect: 'gemini', configPath: '/x/kilo.jsonc', servers, summary: summarizeReport(servers) };
    const text = renderText(report);
    assert.match(text, /VIOLATION server=dirty-srv tool=t path=inputSchema\.properties\.x\.negatable key=negatable/);
    assert.match(text, /RECOMMENDATION: quarantine for gemini runs: --disable dirty-srv/);
    assert.match(text, /UNVERIFIED: auth-srv/);
    assert.match(text, /STATUS auth-required UNVERIFIED/);
  });
});

describe('doctor parseArgs', () => {
  it('defaults and flags', () => {
    const a = parseArgs([]);
    assert.equal(a.dialect, 'gemini');
    assert.equal(a.json, false);
    const b = parseArgs(['--json', '--dialect', 'gemini', '--config', 'c.jsonc', '--timeout-ms', '3000']);
    assert.equal(b.json, true);
    assert.equal(b.config, 'c.jsonc');
    assert.equal(b.timeoutMs, 3000);
  });
});
