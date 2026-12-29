'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { parseWrapperArgs, applyToggle, applyToggleMany, TARGET_SERVER } = require('../scripts/run-combined-without-openrouter.js');

describe('parseWrapperArgs', () => {
  it('splits wrapper flags from passthrough at --', () => {
    const a = parseWrapperArgs(['--config', 'k.jsonc', '--skip-probe', '--', '--arm', 'combined', '--task', 'slugify']);
    assert.equal(a.config, 'k.jsonc');
    assert.equal(a.skipProbe, true);
    assert.deepEqual(a.passthrough, ['--arm', 'combined', '--task', 'slugify']);
  });

  it('collects unrecognized head tokens as passthrough prefix (no -- form)', () => {
    const a = parseWrapperArgs(['--arm', 'combined', '--task', 'median3']);
    assert.deepEqual(a.passthrough, ['--arm', 'combined', '--task', 'median3']);
    assert.equal(a.skipProbe, false);
    assert.equal(a.dryRun, false);
  });

  it('parses --disable as a trimmed csv list', () => {
    const a = parseWrapperArgs(['--disable', 'openrouter, zapier ,resend', '--', '--arm', 'combined']);
    assert.deepEqual(a.disable, ['openrouter', 'zapier', 'resend']);
    assert.deepEqual(a.passthrough, ['--arm', 'combined']);
    assert.equal(parseWrapperArgs(['--', '--x']).disable, null);
  });

  it('parses --runner and --timeout-ms', () => {
    const a = parseWrapperArgs(['--runner', 'r.js', '--timeout-ms', '45000', '--', '--x']);
    assert.equal(a.runner, 'r.js');
    assert.equal(a.timeoutMs, 45000);
    assert.deepEqual(a.passthrough, ['--x']);
  });
});

describe('applyToggle', () => {
  it('disables only the target server and does not mutate the input', () => {
    const cfg = { mcp: { openrouter: { type: 'remote', url: 'https://example.invalid/mcp', enabled: true }, resend: { enabled: true } } };
    const { cfg: next, found } = applyToggle(cfg, TARGET_SERVER, false);
    assert.equal(found, true);
    assert.equal(next.mcp.openrouter.enabled, false);
    assert.equal(next.mcp.openrouter.url, 'https://example.invalid/mcp');
    assert.equal(next.mcp.resend.enabled, true);
    assert.equal(cfg.mcp.openrouter.enabled, true);
  });

  it('reports found=false and leaves cfg unchanged when the server is absent', () => {
    const cfg = { mcp: { resend: { enabled: true } } };
    const { cfg: next, found } = applyToggle(cfg, TARGET_SERVER, false);
    assert.equal(found, false);
    assert.deepEqual(next, cfg);
  });
});

describe('applyToggleMany', () => {
  it('disables every named server, leaves others and the input untouched', () => {
    const cfg = { mcp: { openrouter: { enabled: true }, zapier: { enabled: true }, resend: { enabled: true } } };
    const { cfg: next, found, missing } = applyToggleMany(cfg, ['openrouter', 'zapier'], false);
    assert.equal(found, true);
    assert.deepEqual(missing, []);
    assert.equal(next.mcp.openrouter.enabled, false);
    assert.equal(next.mcp.zapier.enabled, false);
    assert.equal(next.mcp.resend.enabled, true);
    assert.equal(cfg.mcp.openrouter.enabled, true);
  });

  it('reports missing servers by name', () => {
    const cfg = { mcp: { openrouter: { enabled: true } } };
    const { cfg: next, found, missing } = applyToggleMany(cfg, ['openrouter', 'nope'], false);
    assert.equal(found, false);
    assert.deepEqual(missing, ['nope']);
    assert.equal(next.mcp.openrouter.enabled, false);
  });
});
