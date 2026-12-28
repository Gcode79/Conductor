'use strict';

// Conductor-only (ECC-absent) ablation runner: isolated-home provisioning
// (Conductor wiring only, explicit model, optional provider fragment/auth
// copy), ECC-trace scanning (fail-closed), pinned median3 references, and
// argument validation. The live kilo.exe dispatch itself is operator-run
// (scripts/iso/conductor-only-run.js header); no provider is contacted here.

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const {
  MEDIAN3_JS, MEDIAN3_TEST, EXPECTED_SHA256, buildTaskPrompt,
  scanForEcc, provisionConductorOnlyHome, extractProviderConfig, parseArgs, main
} = require('../scripts/iso/conductor-only-run');

const TMP = path.join(__dirname, 'fixtures', `tmp-conductor-only-${process.pid}`);
const home = () => path.join(TMP, 'home');

describe('pinned median3 references', () => {
  it('embedded file contents hash to the pinned EXPECTED_SHA256', () => {
    for (const [name, content] of [['median3.js', MEDIAN3_JS], ['median3.test.js', MEDIAN3_TEST]]) {
      const h = crypto.createHash('sha256').update(content).digest('hex');
      assert.equal(h, EXPECTED_SHA256[name], name);
    }
  });

  it('task prompt embeds the exact files and the result-block contract', () => {
    const prompt = buildTaskPrompt();
    assert.ok(prompt.includes(MEDIAN3_JS));
    assert.ok(prompt.includes(MEDIAN3_TEST));
    assert.ok(prompt.includes('===CONDUCTOR-TEST-RESULT-2==='));
    assert.ok(prompt.includes('conductor-capability-implementation'));
    assert.ok(prompt.includes('conductor-capability-verification'));
    assert.ok(prompt.includes('SEQUENTIALLY'));
  });
});

describe('isolated home provisioning', () => {
  beforeEach(() => fs.rmSync(TMP, { recursive: true, force: true }));
  afterEach(() => fs.rmSync(TMP, { recursive: true, force: true }));

  it('wires both config dirs (16 files each), preserves explicit model + provider, zero ECC hits', () => {
    const prov = provisionConductorOnlyHome({
      home: home(),
      model: 'prov/test-model:free',
      providerConfig: { provider: { prov: { npm: '@ai-sdk/openai-compatible', options: { baseURL: 'http://127.0.0.1:9/v1' } } } }
    });
    assert.equal(prov.dirs.length, 2);
    assert.deepEqual(prov.eccHits, []);
    for (const dir of prov.dirs) {
      const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'kilo.jsonc'), 'utf8'));
      assert.equal(cfg.model, 'prov/test-model:free');
      assert.ok(cfg.provider.prov, 'provider fragment preserved through wiring merge');
      assert.deepEqual(cfg.skills.paths, [path.join(dir, 'skills')]);
      assert.equal(fs.readdirSync(path.join(dir, 'agents')).length, 7, '7 role agents');
      assert.equal(fs.readdirSync(path.join(dir, 'skills')).length, 8, '2 generic + 6 playbook skills');
      assert.ok(fs.existsSync(path.join(dir, 'skills', 'conductor-capability-implementation', 'SKILL.md')));
      assert.ok(fs.existsSync(path.join(dir, 'instructions', 'conductor-sops.md')));
    }
    assert.deepEqual(scanForEcc(home()), []);
  });

  it('copies auth.json when asked (contents never needed by the scan)', () => {
    const srcDir = path.join(TMP, 'real-config');
    fs.mkdirSync(path.join(srcDir, '.config', 'kilo'), { recursive: true });
    fs.writeFileSync(path.join(srcDir, '.config', 'kilo', 'auth.json'), JSON.stringify({ prov: { token: 'dummy-not-scanned-ecc-substring' } }));
    const prov = provisionConductorOnlyHome({ home: home(), model: 'prov/m', copyAuthFrom: srcDir });
    assert.equal(prov.authCopied, true);
    for (const dir of prov.dirs) assert.ok(fs.existsSync(path.join(dir, 'auth.json')), dir);
    assert.deepEqual(scanForEcc(home()), [], 'auth.json content is never scanned');
  });

  it('fails closed: no implicit model, refused scratch homes', () => {
    assert.throws(() => provisionConductorOnlyHome({ home: home() }), /no implicit route/);
    assert.throws(() => provisionConductorOnlyHome({ home: '/', model: 'a/b' }), /refusing to use/);
    assert.throws(() => provisionConductorOnlyHome({ home: path.resolve(__dirname, '..'), model: 'a/b' }), /refusing to use/);
  });

  it('fails closed when an ECC trace survives provisioning (provider fragment carrying ECC refs)', () => {
    assert.throws(
      () => provisionConductorOnlyHome({
        home: home(),
        model: 'prov/m',
        providerConfig: { provider: { prov: { options: { baseURL: 'http://127.0.0.1:9/v1' }, notes: 'see ecc/skills' } } }
      }),
      /ECC trace survived/
    );
  });
});

describe('ECC scan', () => {
  beforeEach(() => fs.rmSync(TMP, { recursive: true, force: true }));
  afterEach(() => fs.rmSync(TMP, { recursive: true, force: true }));

  it('catches name and content traces; ignores auth.json content and benign substrings', () => {
    const root = path.join(TMP, 'scanroot');
    fs.mkdirSync(path.join(root, 'skills', 'ecc-planted'), { recursive: true });
    fs.writeFileSync(path.join(root, 'skills', 'ecc-planted', 'SKILL.md'), 'hello');
    fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
    fs.writeFileSync(path.join(root, 'docs', 'notes.md'), 'see C:/ecc/skills for details');
    fs.writeFileSync(path.join(root, 'docs', 'benign.md'), 'success and correction handling');
    fs.writeFileSync(path.join(root, 'auth.json'), JSON.stringify({ token: 'xxeccxx' }));
    const hits = scanForEcc(root);
    assert.ok(hits.some((h) => h.where === 'name'), JSON.stringify(hits));
    assert.ok(hits.some((h) => h.path.endsWith('notes.md') && h.where === 'content'), JSON.stringify(hits));
    assert.ok(!hits.some((h) => h.path.includes('benign')), 'benign substrings must not flag');
    assert.ok(!hits.some((h) => h.path === 'auth.json'), 'auth.json content must never flag');
  });
});

describe('argument validation (no dispatch without explicit route)', () => {
  it('parseArgs defaults and rejects unknowns', () => {
    const a = parseArgs(['--model', 'p/m', '--tier', 'paid', '--max-cost', '2.5']);
    assert.equal(a.model, 'p/m');
    assert.equal(a.tier, 'paid');
    assert.equal(a.maxCost, 2.5);
    assert.throws(() => parseArgs(['--bogus']), /unknown argument/);
  });

  it('main refuses to dispatch without an explicit model', async () => {
    assert.equal(await main([]), 2);
  });

  it('extractProviderConfig pulls only the model provider object and names ids (never contents) on miss', () => {
    const cfg = { provider: { omniroute: { options: { baseURL: 'http://127.0.0.1:20128/v1' } }, other: {} } };
    const out = extractProviderConfig(cfg, 'omniroute/gemini/gemini-3.1-flash-lite');
    assert.deepEqual(Object.keys(out.provider), ['omniroute']);
    assert.equal(out.provider.omniroute.options.baseURL, 'http://127.0.0.1:20128/v1');
    assert.throws(() => extractProviderConfig(cfg, 'nope/model'), /available providers: omniroute, other/);
  });

  it('main refuses two provider sources at once', async () => {
    assert.equal(await main(['--model', 'a/b', '--provider-config', 'x.json', '--import-provider-from', 'y.jsonc']), 2);
  });

  it('main refuses paid tier without a positive max-cost', async () => {
    assert.equal(await main(['--model', 'a/b', '--tier', 'paid']), 2);
    assert.equal(await main(['--model', 'a/b', '--tier', 'bogus']), 2);
  });
});
