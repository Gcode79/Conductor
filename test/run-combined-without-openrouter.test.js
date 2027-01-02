'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { parseWrapperArgs, applyToggle, applyToggleMany, rewriteBaseUrls, parseRunnerResult, isQuotaAttributed, TARGET_SERVER } = require('../scripts/run-combined-without-openrouter.js');

describe('parseWrapperArgs', () => {
  it('splits wrapper flags from passthrough at --', () => {
    const a = parseWrapperArgs(['--config', 'k.jsonc', '--skip-probe', '--', '--arm', 'combined', '--task', 'slugify']);
    assert.equal(a.config, 'k.jsonc');
    assert.equal(a.skipProbe, true);
    assert.deepEqual(a.passthrough, ['--arm', 'combined', '--task', 'slugify']);
  });

  it('collects unrecognized head tokens as unknown (fail-closed; runner args require --)', () => {
    const a = parseWrapperArgs(['--arm', 'combined', '--task', 'median3']);
    assert.deepEqual(a.unknown, ['--arm', 'combined', '--task', 'median3']);
    assert.deepEqual(a.passthrough, []);
    assert.equal(a.skipProbe, false);
    assert.equal(a.dryRun, false);
  });

  it('flags a wrapper-flag typo as unknown instead of forwarding it to the runner', () => {
    const a = parseWrapperArgs(['--prox', '--', '--arm', 'combined']);
    assert.deepEqual(a.unknown, ['--prox']);
    assert.equal(a.proxy, false);
    assert.deepEqual(a.passthrough, ['--arm', 'combined']);
  });

  it('parses --disable as a trimmed csv list', () => {
    const a = parseWrapperArgs(['--disable', 'openrouter, zapier ,resend', '--', '--arm', 'combined']);
    assert.deepEqual(a.disable, ['openrouter', 'zapier', 'resend']);
    assert.deepEqual(a.passthrough, ['--arm', 'combined']);
    assert.equal(parseWrapperArgs(['--', '--x']).disable, null);
  });

  it('parses --proxy, --proxy-port and --upstream', () => {
    const a = parseWrapperArgs(['--proxy', '--proxy-port', '20149', '--upstream', 'http://127.0.0.1:20148', '--', '--arm', 'combined']);
    assert.equal(a.proxy, true);
    assert.equal(a.proxyPort, 20149);
    assert.equal(a.upstream, 'http://127.0.0.1:20148');
    assert.deepEqual(a.passthrough, ['--arm', 'combined']);
    assert.equal(parseWrapperArgs(['--', '--x']).proxy, false);
  });

  it('parses --pace-ms (default 0)', () => {
    assert.equal(parseWrapperArgs(['--proxy', '--pace-ms', '20000', '--', '--x']).paceMs, 20000);
    assert.equal(parseWrapperArgs(['--', '--x']).paceMs, 0);
  });

  it('parses --retry-on-quota and --cooldown-ms (defaults 0 / 300000)', () => {
    const a = parseWrapperArgs(['--retry-on-quota', '3', '--cooldown-ms', '60000', '--', '--x']);
    assert.equal(a.retryOnQuota, 3);
    assert.equal(a.cooldownMs, 60000);
    const d = parseWrapperArgs(['--', '--x']);
    assert.equal(d.retryOnQuota, 0);
    assert.equal(d.cooldownMs, 300000);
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
    const { cfg: next, found } = applyToggle(cfg, 'openrouter', false);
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

describe('parseRunnerResult + isQuotaAttributed (Phase 4c retry predicate)', () => {
  const quotaResult = { ok: false, diagnostics: { kiloStreamError: { line: 'All credentials for model x' } } };

  it('extracts the trailing JSON result tolerantly', () => {
    assert.deepEqual(parseRunnerResult(JSON.stringify(quotaResult, null, 2)), quotaResult);
    assert.deepEqual(parseRunnerResult(`preamble line\n${JSON.stringify(quotaResult, null, 2)}\n`), quotaResult);
    assert.equal(parseRunnerResult(''), null);
    assert.equal(parseRunnerResult('no json here'), null);
    assert.equal(parseRunnerResult('{broken'), null);
    assert.equal(parseRunnerResult(null), null);
  });

  it('retries only on ok:false with in-band kiloStreamError', () => {
    assert.equal(isQuotaAttributed(quotaResult), true);
    assert.equal(isQuotaAttributed({ ok: false, diagnostics: { kiloStreamError: null } }), false);
    assert.equal(isQuotaAttributed({ ok: false }), false);
    assert.equal(isQuotaAttributed({ ok: true, diagnostics: { kiloStreamError: { line: 'x' } } }), false);
    assert.equal(isQuotaAttributed(null), false);
    assert.equal(isQuotaAttributed(undefined), false);
  });
});

describe('rewriteBaseUrls', () => {
  it('rewrites provider baseURLs on the upstream port, preserves paths, never mutates input', () => {
    const cfg = {
      provider: {
        omniroute: { options: { baseURL: 'http://localhost:20128/v1', apiKey: 'keep-me' }, models: { 'gemini/x': {} } },
        other: { options: { baseURL: 'http://127.0.0.1:9999/v1' } },
      },
      mcp: { zapier: { enabled: true } },
    };
    const before = JSON.stringify(cfg);
    const { cfg: next, replaced } = rewriteBaseUrls(cfg, 20128, 'http://127.0.0.1:20129');
    assert.equal(JSON.stringify(cfg), before, 'input untouched');
    assert.equal(next.provider.omniroute.options.baseURL, 'http://127.0.0.1:20129/v1');
    assert.equal(next.provider.omniroute.options.apiKey, 'keep-me');
    assert.equal(next.provider.other.options.baseURL, 'http://127.0.0.1:9999/v1');
    assert.equal(replaced.length, 1);
    assert.equal(replaced[0].provider, 'omniroute');
    assert.equal(replaced[0].path, 'omniroute.options.baseURL');
    assert.equal(replaced[0].fromOrigin, 'http://localhost:20128');
  });

  it('returns no replacements when no baseURL matches', () => {
    const { cfg: next, replaced } = rewriteBaseUrls({ provider: { a: { options: { baseURL: 'http://x:1/v1' } } } }, 20128, 'http://127.0.0.1:20129');
    assert.deepEqual(replaced, []);
    assert.equal(next.provider.a.options.baseURL, 'http://x:1/v1');
    assert.deepEqual(rewriteBaseUrls({}, 20128, 'http://127.0.0.1:20129').replaced, []);
    assert.deepEqual(rewriteBaseUrls(null, 20128, 'http://127.0.0.1:20129').replaced, []);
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
