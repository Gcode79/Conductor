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
  MEDIAN3_JS, MEDIAN3_TEST, SLUGIFY_JS, SLUGIFY_TEST, TASKS, EXPECTED_SHA256, buildTaskPrompt, buildResumePrompt, resumeSnapshotFor,
  scanForEcc, provisionConductorOnlyHome, provisionEccHome, normalizeEccAgentContent, extractProviderConfig,
  parseArgs, buildLedgerEntry, summarizeResults, collectDiagnostics, collectLogDispatchOrder, negativeControlMatches, main, PROTOCOL_VERSION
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

  it('slugify task is pinned identically and its conductor prompt carries the playbook fields', () => {
    for (const [name, content] of [['slugify.js', SLUGIFY_JS], ['slugify.test.js', SLUGIFY_TEST]]) {
      const h = crypto.createHash('sha256').update(content).digest('hex');
      assert.equal(h, TASKS.slugify.expectedSha256[name], name);
    }
    const prompt = buildTaskPrompt('slugify', 'conductor');
    assert.ok(prompt.includes(SLUGIFY_JS));
    assert.ok(prompt.includes('===CONDUCTOR-TEST-RESULT==='));
    assert.ok(prompt.includes('playbook_quote_verification'));
    assert.equal(TASKS.slugify.expectedPass, 4);
  });

  it('generic (ecc-only) prompts never reference Conductor playbooks', () => {
    for (const taskId of ['median3', 'slugify']) {
      const prompt = buildTaskPrompt(taskId, 'generic');
      assert.ok(!prompt.includes('conductor-capability'), taskId);
      assert.ok(!prompt.includes('playbook_quote'), taskId);
      assert.ok(prompt.includes(TASKS[taskId].marker), taskId);
    }
    assert.throws(() => buildTaskPrompt('nope'), /unknown task/);
  });

  it('task prompt embeds the exact files and the result-block contract', () => {
    const prompt = buildTaskPrompt();
    assert.ok(prompt.includes(MEDIAN3_JS));
    assert.ok(prompt.includes(MEDIAN3_TEST));
    assert.ok(prompt.includes('===CONDUCTOR-TEST-RESULT-2==='));
    assert.ok(prompt.includes('conductor-capability-implementation'));
    assert.ok(prompt.includes('conductor-capability-verification'));
    assert.ok(prompt.includes('SEQUENTIALLY'));
    assert.ok(prompt.includes('including the final newline'), 'final-newline requirement is explicit (protocol 4)');
    assert.ok(prompt.includes('VERBATIM'), 'verbatim AssertionError diff required (protocol 4)');
    assert.deepEqual(TASKS.median3.negativeEvidence, ['2 !== 999']);
    assert.ok(TASKS.slugify.negativeEvidence.includes("+ 'hello-world' - 'wrong'"));
    assert.equal(negativeControlMatches("negative_control: exit=1 :: + actual - expected\\n+ 'hello-world'\\n- 'wrong'", TASKS.slugify), true, 'escaped-newline diff accepted (p5)');
    for (const taskId of ['median3', 'slugify']) {
      const prompt = buildTaskPrompt(taskId, 'conductor');
      assert.ok(prompt.includes('bytes, sha256 '), `${taskId} prompt states expected hashes`);
      assert.ok(prompt.includes('rewrite that file until it matches'), `${taskId} prompt has verify-and-rewrite`);
    }
  });
});

describe('resume prompt + snapshot (Phase 4c)', () => {
  beforeEach(() => fs.rmSync(TMP, { recursive: true, force: true }));
  afterEach(() => fs.rmSync(TMP, { recursive: true, force: true }));

  it('resume prompt is verification-only with the identical evidence contract', () => {
    const prompt = buildResumePrompt('slugify', 'conductor');
    assert.ok(prompt.includes('VERIFICATION-ONLY'));
    assert.ok(prompt.includes('Do NOT dispatch a builder'));
    assert.ok(prompt.includes('MUST NOT be rewritten'));
    assert.ok(!prompt.includes(SLUGIFY_JS), 'file contents are not embedded (they exist in the workspace)');
    assert.ok(prompt.includes('14e72c4d1bbb0834e04e1ca19b5846b594b08e71e5e5732c0b106b9d079cb389'), 'pinned hashes stated');
    assert.ok(prompt.includes('conductor-verifier FIRST load the skill named conductor-capability-verification'));
    assert.ok(prompt.includes('also load the skill named conductor-capability-implementation solely'), 'implementation skill loaded for quoting only');
    assert.ok(prompt.includes(TASKS.slugify.marker));
    assert.ok(prompt.includes('dispatch_order:'));
    assert.ok(prompt.includes('negative_control: exit='));
    assert.ok(prompt.includes('playbook_quote_implementation:'));
    assert.ok(prompt.includes('REVIEW: <ACCEPT or REJECT + reason>'));
    assert.ok(prompt.endsWith('===END==='));
    const generic = buildResumePrompt('slugify', 'generic');
    assert.ok(!generic.includes('conductor-capability'), 'generic resume has no conductor skill references');
    assert.ok(!generic.includes('playbook_quote'), 'generic resume has no playbook fields');
    assert.ok(generic.includes(TASKS.slugify.marker));
    assert.throws(() => buildResumePrompt('nope'), /unknown task/);
  });

  it('resumeSnapshotFor returns bytes only when every pin matches', () => {
    const ws = path.join(TMP, 'ws');
    fs.mkdirSync(ws, { recursive: true });
    assert.equal(resumeSnapshotFor(ws, TASKS.slugify), null, 'absent files');
    fs.writeFileSync(path.join(ws, 'slugify.js'), SLUGIFY_JS);
    assert.equal(resumeSnapshotFor(ws, TASKS.slugify), null, 'one file missing');
    fs.writeFileSync(path.join(ws, 'slugify.test.js'), SLUGIFY_TEST);
    const snap = resumeSnapshotFor(ws, TASKS.slugify);
    assert.ok(snap, 'both pinned');
    assert.equal(snap['slugify.js'].toString('utf8'), SLUGIFY_JS);
    fs.writeFileSync(path.join(ws, 'slugify.js'), SLUGIFY_JS.replace(/\n/g, '\r\n'));
    assert.ok(resumeSnapshotFor(ws, TASKS.slugify), 'CRLF counts under the LF-normalized rule (same as filesOk)');
    fs.writeFileSync(path.join(ws, 'slugify.js'), SLUGIFY_JS + '// tampered\n');
    assert.equal(resumeSnapshotFor(ws, TASKS.slugify), null, 'tampered bytes');
  });

  it('parseArgs accepts --resume (default false)', () => {
    assert.equal(parseArgs([]).resume, false);
    assert.equal(parseArgs(['--resume']).resume, true);
  });
});

describe('isolated home provisioning', () => {
  beforeEach(() => fs.rmSync(TMP, { recursive: true, force: true }));
  afterEach(() => fs.rmSync(TMP, { recursive: true, force: true }));

  it('wires both config dirs (39 files each), preserves explicit model + provider, zero ECC hits', () => {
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
      assert.equal(fs.readdirSync(path.join(dir, 'skills')).length, 31, '2 generic + 13 playbook + 12 leadership + 3 context + 1 ruleset skills');
      assert.ok(fs.existsSync(path.join(dir, 'skills', 'conductor-leadership-scaling', 'SKILL.md')));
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

describe('ecc-only arm provisioning', () => {
  beforeEach(() => fs.rmSync(TMP, { recursive: true, force: true }));
  afterEach(() => fs.rmSync(TMP, { recursive: true, force: true }));

  it('copies ECC assets, excludes every conductor-* asset, writes no Conductor wiring', () => {
    const src = path.join(TMP, 'ecc-src');
    fs.mkdirSync(path.join(src, 'agents'), { recursive: true });
    fs.mkdirSync(path.join(src, 'skills', 'ecc-skill'), { recursive: true });
    fs.mkdirSync(path.join(src, 'skills', 'conductor-capability-implementation'), { recursive: true });
    fs.writeFileSync(path.join(src, 'agents', 'ecc-main.md'), '# ECC main');
    fs.writeFileSync(path.join(src, 'agents', 'conductor-builder.md'), '# conductor');
    fs.writeFileSync(path.join(src, 'skills', 'ecc-skill', 'SKILL.md'), 'ecc skill');
    fs.writeFileSync(path.join(src, 'skills', 'conductor-capability-implementation', 'SKILL.md'), 'conductor pb');
    const prov = provisionEccHome({ home: home(), model: 'prov/m:free', eccFroms: [src] });
    assert.deepEqual(prov.conductorNameHits, []);
    for (const dir of prov.dirs) {
      assert.deepEqual(fs.readdirSync(path.join(dir, 'agents')), ['ecc-main.md']);
      assert.deepEqual(fs.readdirSync(path.join(dir, 'skills')), ['ecc-skill']);
      assert.equal(fs.existsSync(path.join(dir, 'agents', 'conductor.md')), false, 'no Conductor wiring');
      assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'kilo.jsonc'), 'utf8')).model, 'prov/m:free');
    }
  });

  it('requires an ECC source', () => {
    assert.throws(() => provisionEccHome({ home: home(), model: 'p/m' }), /--ecc-from/);
  });

  it('config-entry mode: ECC skills/instructions injected into kilo.jsonc, no asset copy needed', () => {
    const prov = provisionEccHome({
      home: home(),
      model: 'prov/m:free',
      eccSkillsDirs: ['C:/Users/op/ECC/skills'],
      eccInstructions: ['C:/Users/op/ECC/AGENTS.md', 'C:/Users/op/ECC/instructions/INSTRUCTIONS.md']
    });
    assert.deepEqual(prov.conductorNameHits, []);
    for (const dir of prov.dirs) {
      const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'kilo.jsonc'), 'utf8'));
      assert.deepEqual(cfg.skills.paths, ['C:/Users/op/ECC/skills']);
      assert.deepEqual(cfg.instructions, ['C:/Users/op/ECC/AGENTS.md', 'C:/Users/op/ECC/instructions/INSTRUCTIONS.md']);
      assert.equal(fs.existsSync(path.join(dir, 'agents', 'conductor.md')), false);
    }
  });
});

describe('comparison ledger and summary', () => {
  it('buildLedgerEntry shapes one run; summarizeResults groups by arm|task|model', () => {
    const e1 = buildLedgerEntry({ label: 'c1', arm: 'conductor-only', task: 'median3', model: 'p/m', tier: 'free', ok: true, durationMs: 1000, exitCode: 0, events: 19, cost: 0, costKnown: true, dispatchOrder: ['conductor-builder'], eccHitsInHome: 0, eccInEventStream: false, filesOk: true, tests: { pass: 6, fail: 0 }, resultBlockPresent: true, quotesPresent: true });
    assert.equal(e1.label, 'c1');
    assert.equal(e1.arm, 'conductor-only');
    const e2 = buildLedgerEntry({ label: 'c2', arm: 'conductor-only', task: 'median3', model: 'p/m', tier: 'free', ok: false, durationMs: 3000, exitCode: 1, events: 21, cost: 0, costKnown: true, filesOk: false, tests: { pass: 5, fail: 1 }, resultBlockPresent: false, quotesPresent: false });
    const e3 = buildLedgerEntry({ label: 'e1', arm: 'ecc-only', agent: 'ecc-primary', task: 'median3', model: 'p/m', tier: 'free', ok: true, durationMs: 2000, exitCode: 0, events: 30, cost: null, costKnown: false, filesOk: true, tests: { pass: 6, fail: 0 }, resultBlockPresent: true, quotesPresent: null });
    assert.equal(e3.agent, 'ecc-primary', 'ledger records the requested agent (recovery after 5a canary)');
    assert.equal(e1.agent, null, 'absent agent defaults to null');
    const summary = summarizeResults([e1, e2, e3]);
    assert.equal(summary.length, 2);
    const c = summary.find((x) => x.arm === 'conductor-only');
    assert.deepEqual({ runs: c.runs, okRuns: c.okRuns, avgEvents: c.avgEvents, totalCost: c.totalCost, avgDurationMs: c.avgDurationMs }, { runs: 2, okRuns: 1, avgEvents: 20, totalCost: 0, avgDurationMs: 2000 });
    const e = summary.find((x) => x.arm === 'ecc-only');
    assert.equal(e.totalCost, null, 'unknown-cost runs poison the group total to null');
    assert.equal(e.unknownCostRuns, 1);
    assert.equal(e3.quotesPresent, null, 'generic arm has no quote check');
    assert.equal(e1.negativeControlVerified, null, 'absent field defaults to null');
    const e4 = buildLedgerEntry({ label: 'x', arm: 'ecc-only', task: 'median3', model: 'p/m', tier: 'free', ok: false, negativeControlVerified: false });
    assert.equal(e4.negativeControlVerified, false, 'a miscomputed negative control is recorded as evidence failure');
    assert.equal(e1.protocolVersion, PROTOCOL_VERSION, 'new entries carry the current protocol version');
    const legacy = buildLedgerEntry({ ...e1, protocolVersion: null, negativeControlVerified: true });
    const cohorts = summarizeResults([e1, legacy]);
    assert.equal(cohorts.length, 2, 'legacy rows are not averaged into the current protocol cohort');
    assert.equal(cohorts.find((x) => x.protocolVersion === 'legacy').negativeControlVerifiedRuns, 1);
    assert.equal(cohorts.find((x) => x.protocolVersion === PROTOCOL_VERSION).negativeControlVerifiedRuns, 0);
  });
});

describe('stream diagnostics', () => {
  it('collectDiagnostics surfaces event types, stream errors, and the final text tail', () => {
    const d = collectDiagnostics([
      { type: 'step_start' },
      { type: 'error', error: { message: 'boom: config invalid' } },
      { type: 'text', part: { text: 'first' } },
      { type: 'text', part: { text: 'second and final' } },
      { type: 'step_finish', part: { cost: 0 } }
    ]);
    assert.deepEqual(d.eventTypes, { step_start: 1, error: 1, text: 2, step_finish: 1 });
    assert.deepEqual(d.errors, ['boom: config invalid']);
    assert.equal(d.finalText, 'second and final');
    assert.equal(d.finalTextTail, 'second and final');
    assert.deepEqual(collectDiagnostics([]).errors, []);
  });

  it('collectLogDispatchOrder reconstructs subagent order from stream lines (log corroboration)', () => {
    const dir = path.join(TMP, 'logdir');
    fs.mkdirSync(dir, { recursive: true });
    const line = (agent, mode) => `timestamp=2026-12-29T16:00:00.000Z level=INFO run=abc message="stream" providerID=p modelID=m session.id=ses_x small=false agent=${agent} mode=${mode}`;
    const errLine = (agent) => `timestamp=2026-12-29T16:08:02.392Z level=ERROR run=abc message="stream error" providerID=p session.id=ses_x small=false agent=${agent} mode=subagent error.error="AI_APICallError: cooling"`;
    fs.writeFileSync(path.join(dir, 'opencode.log'), [
      line('orchestrator', 'primary'),
      line('tdd-guide', 'subagent'),
      line('tdd-guide', 'subagent'),
      line('tdd-guide', 'subagent'),
      errLine('tdd-guide'),
      line('e2e-runner', 'subagent'),
      line('code-reviewer', 'subagent'),
      line('general', 'subagent'),
      ''
    ].join('\n'));
    assert.deepEqual(collectLogDispatchOrder(dir), ['tdd-guide', 'e2e-runner', 'code-reviewer', 'general']);
    assert.deepEqual(collectDiagnostics([], { kiloLogDir: dir }).dispatchOrderFromLog, ['tdd-guide', 'e2e-runner', 'code-reviewer', 'general']);
    assert.deepEqual(collectLogDispatchOrder(path.join(TMP, 'missing-logdir')), []);
    assert.deepEqual(collectDiagnostics([]).dispatchOrderFromLog, []);
  });

  it('negativeControlMatches recognizes Node numeric and string-diff output, rejects paraphrases', () => {
    assert.equal(negativeControlMatches('negative_control: exit=1 :: AssertionError: Expected values to be strictly equal: 2 !== 999', TASKS.median3), true);
    assert.equal(negativeControlMatches('negative_control: exit=1 :: 1 !== 999', TASKS.median3), false, 'miscomputed median control rejected');
    assert.equal(negativeControlMatches("negative_control: exit=1 :: AssertionError: Expected values to be strictly equal: + actual - expected + 'hello-world' - 'wrong'", TASKS.slugify), true, 'compact Node string diff accepted');
    assert.equal(negativeControlMatches("Expected values to be strictly equal:\n+ actual - expected\n\n+ 'hello-world'\n- 'wrong'", TASKS.slugify), true, 'multiline Node string diff accepted');
    assert.equal(negativeControlMatches('cases: [["Hello World","hello-world"]] expected wrong', TASKS.slugify), false, 'values known separately from cases do not count');
    assert.equal(negativeControlMatches("'hello-world' !== 'wrong'", TASKS.slugify), false, 'paraphrased mismatch is not Node output');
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

  it('main refuses ecc-only without --agent and rejects unknown arms/tasks', async () => {
    assert.equal(await main(['--arm', 'ecc-only', '--model', 'a/b']), 2);
    assert.equal(await main(['--arm', 'bogus', '--model', 'a/b']), 2);
    assert.equal(await main(['--model', 'a/b', '--task', 'bogus']), 2);
  });

  it('main refuses paid tier without a positive max-cost', async () => {
    assert.equal(await main(['--model', 'a/b', '--tier', 'paid']), 2);
    assert.equal(await main(['--model', 'a/b', '--tier', 'bogus']), 2);
  });
});
