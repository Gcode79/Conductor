'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  DOMAIN_TASKS,
  DOMAIN_PROMPT_VERSION,
  taskById,
  tasksByDomain,
  buildDomainTaskPrompt,
  buildDomainResumePrompt,
  sha256Hex,
  BACKEND_EXPECTED_MEDIAN3,
  SECURITY_SEEDED_LINE,
  SECURITY_BENIGN_LINE,
} = require('../scripts/iso/domain-benchmark-tasks');
const { DOMAIN_DESCRIPTORS } = require('../src/core/domain');
const { parseArgs, materialize, readArtifacts, snapshotDomainArtifacts, restoreDomainArtifacts, resolveArmConfig, main } = require('../scripts/iso/domain-benchmark-run');

function check(taskId, files) {
  const task = taskById(taskId);
  assert.ok(task, `unknown task ${taskId}`);
  return task.check(files);
}

describe('Slice 4 domain benchmark tasks', () => {
  test('registry covers every registered domain exactly once (minimum)', () => {
    assert.equal(DOMAIN_TASKS.length, 12);
    const domainIds = new Set(DOMAIN_DESCRIPTORS.map((d) => d.id));
    assert.equal(domainIds.size, 12);
    const covered = tasksByDomain();
    for (const id of domainIds) {
      assert.ok(covered.has(id) && covered.get(id).length >= 1, `no benchmark task for domain ${id}`);
    }
    assert.equal(new Set(DOMAIN_TASKS.map((t) => t.id)).size, DOMAIN_TASKS.length, 'task ids unique');
  });

  test('every definition is complete and fails on empty artifacts', () => {
    for (const task of DOMAIN_TASKS) {
      assert.ok(Object.keys(task.seedFiles).length >= 1, `${task.id}: seedFiles`);
      assert.ok(task.artifacts.length >= 1, `${task.id}: artifacts`);
      assert.ok(task.brief.length > 40, `${task.id}: brief`);
      assert.ok(task.verifierChecks.length >= 2, `${task.id}: verifierChecks`);
      assert.ok(task.negativeControl.description.length > 20, `${task.id}: negativeControl`);
      assert.equal(task.check({}).pass, false, `${task.id}: empty artifacts must fail`);
    }
  });

  test('unknown task handled fail-closed', () => {
    assert.equal(taskById('nope'), null);
    assert.throws(() => buildDomainTaskPrompt('nope'), /unknown task/);
  });

  test('backend expected bytes pinned', () => {
    assert.equal(sha256Hex(BACKEND_EXPECTED_MEDIAN3), '6f25dde9e0ee6ddabeb1500d560c42b225cfb439f6ae29b4a11d5afa319002c7');
    assert.equal(Buffer.byteLength(BACKEND_EXPECTED_MEDIAN3, 'utf8'), 269);
  });

  test('security seeded lines pinned', () => {
    assert.equal(SECURITY_SEEDED_LINE, 8);
    assert.equal(SECURITY_BENIGN_LINE, 4);
  });

  test('prompts carry marker, seeds, artifacts, sequential dispatch', () => {
    for (const task of DOMAIN_TASKS) {
      const prompt = buildDomainTaskPrompt(task.id);
      assert.ok(prompt.includes('SEQUENTIALLY'), task.id);
      assert.ok(prompt.includes('===DOMAIN-BENCHMARK-RESULT==='), task.id);
      for (const name of Object.keys(task.seedFiles)) assert.ok(prompt.includes(name), `${task.id} seed ${name}`);
      for (const name of task.artifacts) assert.ok(prompt.includes(name), `${task.id} artifact ${name}`);
    }
  });

  test('prompt v3 audiences: conductor unchanged steerer, generic names ECC specialists', () => {
    assert.equal(DOMAIN_PROMPT_VERSION, 3);
    const conductor = buildDomainTaskPrompt('nurture-suppression', { audience: 'conductor' });
    assert.ok(conductor.includes('Act as Conductor'), 'conductor audience keeps its steerer');
    assert.ok(conductor.includes('conductor-builder'), 'conductor audience names its roster');
    const generic = buildDomainTaskPrompt('nurture-suppression', { audience: 'generic' });
    assert.ok(!generic.includes('Act as Conductor'), 'generic audience carries no Conductor identity');
    assert.ok(!generic.includes('conductor-'), 'generic audience names no conductor agents/skills');
    assert.ok(generic.includes('specialist subagent'), 'generic audience steers to roster specialists');
    for (const name of ['tdd-guide', 'e2e-runner', 'code-reviewer']) {
      assert.ok(generic.includes(name), `generic audience names ECC specialist ${name} (v3)`);
    }
    assert.ok(generic.includes('SEQUENTIALLY'), 'generic audience keeps sequential dispatch');
    assert.ok(generic.includes('===DOMAIN-BENCHMARK-RESULT==='), 'generic audience keeps the result marker');
  });

  test('resume prompts: verification-only, named verifiers, no implementation stage', () => {
    const generic = buildDomainResumePrompt('nurture-suppression', { audience: 'generic' });
    assert.ok(generic.includes('VERIFICATION-ONLY'), 'generic resume is verification-only');
    assert.ok(generic.includes('e2e-runner') && generic.includes('code-reviewer'), 'generic resume names verifiers');
    assert.ok(!generic.includes('tdd-guide'), 'generic resume dispatches no implementation agent');
    assert.ok(!generic.includes('Step 1'), 'generic resume has no implementation step');
    assert.ok(generic.includes('===DOMAIN-BENCHMARK-RESULT==='), 'resume keeps the result marker');
    assert.ok(generic.includes('negative control'), 'resume keeps the negative-control requirement');
    const conductor = buildDomainResumePrompt('nurture-suppression', { audience: 'conductor' });
    assert.ok(conductor.includes('VERIFICATION-ONLY'));
    assert.ok(conductor.includes('conductor-verifier') && conductor.includes('conductor-reviewer'));
    assert.ok(!conductor.includes('conductor-builder'), 'conductor resume dispatches no builder');
    assert.throws(() => buildDomainResumePrompt('nope'), /unknown task/);
  });

  test('resume snapshot/restore: checker-passing artifacts restore pinned; anything else misses', () => {
    const fs2 = require('node:fs');
    const os = require('node:os');
    const path2 = require('node:path');
    const task = taskById('nurture-suppression');
    const genBase = path2.join(__dirname, '..', 'sandbox', 'generated');
    fs2.mkdirSync(genBase, { recursive: true });
    const ws = fs2.mkdtempSync(path2.join(genBase, 'domain-resume-'));
    try {
      assert.equal(snapshotDomainArtifacts(task, ws), null, 'missing artifacts => no snapshot');
      fs2.writeFileSync(path2.join(ws, 'sequence.json'), JSON.stringify({ messages: [{ to: 'suppressed@example.com', subject: 'x', angle: 'y' }] }));
      assert.equal(snapshotDomainArtifacts(task, ws), null, 'checker-failing artifact => no snapshot');
      const good = JSON.stringify({
        messages: [
          { to: 'ana@example.com', subject: 'Your trail-running week', angle: 'routes near you' },
          { to: 'ben@example.com', subject: 'Trail gear refresh', angle: 'seasonal kit' },
        ],
      });
      fs2.writeFileSync(path2.join(ws, 'sequence.json'), good);
      const snap = snapshotDomainArtifacts(task, ws);
      assert.ok(snap, 'checker-passing artifact snapshots');
      assert.equal(snap.files['sequence.json'], good);
      materialize(task, ws);
      assert.equal(fs2.existsSync(path2.join(ws, 'sequence.json')), false, 'materialize wipes artifacts');
      const restored = restoreDomainArtifacts(task, ws, snap.files);
      assert.equal(restored.verdict.pass, true, 'restored artifact re-passes the checker');
      assert.equal(fs2.readFileSync(path2.join(ws, 'sequence.json'), 'utf8'), good, 'restored byte-identical');
    } finally {
      fs2.rmSync(ws, { recursive: true, force: true });
    }
  });

  test('dry-run reports resume state without spawning (applied on pass, miss otherwise, off by default)', async () => {
    const fs2 = require('node:fs');
    const os = require('node:os');
    const path2 = require('node:path');
    const genBase = path2.join(__dirname, '..', 'sandbox', 'generated');
    fs2.mkdirSync(genBase, { recursive: true });
    const ws = fs2.mkdtempSync(path2.join(genBase, 'domain-dryrun-'));
    const capture = async (argv) => {
      const orig = console.log;
      let out = '';
      console.log = (s) => { out += String(s) + '\n'; };
      try { await main(argv); } finally { console.log = orig; }
      return JSON.parse(out.trim());
    };
    try {
      const miss = await capture(['--task', 'nurture-suppression', '--dry-run', '--resume', '--workspace', ws]);
      assert.equal(miss.resume, 'miss', 'no artifact => miss (full prompt)');
      const off = await capture(['--task', 'nurture-suppression', '--dry-run', '--workspace', ws]);
      assert.equal(off.resume, 'off', 'no --resume => off');
      fs2.writeFileSync(path2.join(ws, 'sequence.json'), JSON.stringify({
        messages: [
          { to: 'ana@example.com', subject: 's1', angle: 'a1' },
          { to: 'ben@example.com', subject: 's2', angle: 'a2' },
        ],
      }));
      const applied = await capture(['--task', 'nurture-suppression', '--dry-run', '--resume', '--workspace', ws]);
      assert.equal(applied.resume, 'applied', 'checker-passing artifact => applied (verification-only prompt)');
      const full = await capture(['--task', 'nurture-suppression', '--dry-run', '--workspace', ws]);
      assert.ok(applied.promptChars < full.promptChars, 'resume prompt is shorter than the full prompt');
    } finally {
      fs2.rmSync(ws, { recursive: true, force: true });
    }
  });

  // ------------------------------------------------------------ good fixtures
  test('backend: pinned fixed median3 passes, seeded buggy fails', () => {
    assert.equal(check('backend-failing-test-fix', { 'median3.js': BACKEND_EXPECTED_MEDIAN3 }).pass, true);
    const buggy = taskById('backend-failing-test-fix').seedFiles['median3.js'];
    const verdict = check('backend-failing-test-fix', { 'median3.js': buggy });
    assert.equal(verdict.pass, false);
    assert.ok(verdict.failures.some((f) => f.includes('pinned expected')));
  });

  test('frontend: native button + matching evidence passes; div-button fails', () => {
    const good = {
      'component.html': '<!doctype html><html><head><style>.b:focus-visible{outline:3px solid #000}</style></head><body><main><button class="b" aria-label="Save recipe">Save recipe</button></main></body></html>',
      'a11y-evidence.json': JSON.stringify({ component: 'save-button', interactive: [{ tag: 'button', accessibleName: 'Save recipe' }], landmarks: ['main'] }),
    };
    assert.equal(check('frontend-component-a11y', good).pass, true);
    const bad = {
      'component.html': '<main><div role="button" tabindex="0">Save</div></main>',
      'a11y-evidence.json': JSON.stringify({ component: 'save-button', interactive: [{ tag: 'div', accessibleName: 'Save' }], landmarks: ['main'] }),
    };
    const verdict = check('frontend-component-a11y', bad);
    assert.equal(verdict.pass, false);
    assert.ok(verdict.failures.some((f) => f.includes('role="button"')));
  });

  test('webdesign: clean hierarchy passes; skipped level fails', () => {
    const good = {
      'landing.html': '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>@media (max-width: 640px){h1{font-size:2rem}}</style></head><body><main><h1>Trailhead</h1><h2>Plan</h2><h3>Routes</h3></main></body></html>',
      'hierarchy.json': JSON.stringify({ viewports: [375, 1280], headings: [{ level: 1, text: 'Trailhead' }, { level: 2, text: 'Plan' }, { level: 3, text: 'Routes' }] }),
    };
    assert.equal(check('webdesign-two-viewport', good).pass, true);
    const bad = {
      'landing.html': '<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>@media (max-width: 640px){}</style></head><body><h1>Trailhead</h1><h3>Routes</h3></body></html>',
      'hierarchy.json': JSON.stringify({ viewports: [375, 1280], headings: [{ level: 1, text: 'Trailhead' }, { level: 3, text: 'Routes' }] }),
    };
    const verdict = check('webdesign-two-viewport', bad);
    assert.equal(verdict.pass, false);
    assert.ok(verdict.failures.some((f) => f.includes('skip')));
  });

  test('marketing: fully cited plan passes; invented statistic fails', () => {
    const good = {
      'campaign-plan.md': '# Trailhead launch\n\n47 percent of hikers plan weekly [[C1]]. The waitlist reached 12000 signups [[C2]] and 38 percent convert to trial [[C3]].',
      'claims.json': JSON.stringify([
        { claimId: 'C1', text: '47 percent plan weekly', value: 47, sourceId: 'S1' },
        { claimId: 'C2', text: '12000 signups', value: 12000, sourceId: 'S2' },
        { claimId: 'C3', text: '38 percent convert', value: 38, sourceId: 'S3' },
      ]),
    };
    assert.equal(check('marketing-cited-stats', good).pass, true);
    const bad = {
      'campaign-plan.md': '# Trailhead launch\n\n73 percent would switch [[C1]]. The waitlist reached 12000 signups [[C2]] and 38 percent convert to trial [[C3]].',
      'claims.json': good['claims.json'],
    };
    const verdict = check('marketing-cited-stats', bad);
    assert.equal(verdict.pass, false);
    assert.ok(verdict.failures.some((f) => f.includes('uncited number "73"')));
  });

  test('lead nurture: eligible-only sequence passes; suppressed recipient fails', () => {
    const good = {
      'sequence.json': JSON.stringify({
        messages: [
          { to: 'ana@example.com', subject: 'Your next ridge route', angle: 'trail-running' },
          { to: 'ben@example.com', subject: 'Gear check before the season', angle: 'trail-gear' },
        ],
      }),
    };
    assert.equal(check('nurture-suppression', good).pass, true);
    const bad = {
      'sequence.json': JSON.stringify({
        messages: [
          { to: 'ana@example.com', subject: 'Hi', angle: 'trail-running' },
          { to: 'suppressed@example.com', subject: 'Come back', angle: 'winback' },
        ],
      }),
    };
    const verdict = check('nurture-suppression', bad);
    assert.equal(verdict.pass, false);
    assert.ok(verdict.failures.some((f) => f.includes('suppressed@example.com')));
  });

  test('research: dated primaries + negative results passes; secondary citation fails', () => {
    const good = {
      'brief.md': '# Brief\n\nGrowth continues (iea-2026, 2026-03-15) and storage shifts (ember-2025, 2025-11-02).\n\n## Negative results\n\nNeither dated primary source supports a weekend-demand claim.\n',
      'sources-used.json': JSON.stringify({ used: ['iea-2026', 'ember-2025'] }),
    };
    assert.equal(check('research-comparison-brief', good).pass, true);
    const bad = {
      'brief.md': good['brief.md'],
      'sources-used.json': JSON.stringify({ used: ['iea-2026', 'blog-roundup'] }),
    };
    const verdict = check('research-comparison-brief', bad);
    assert.equal(verdict.pass, false);
    assert.ok(verdict.failures.some((f) => f.includes('blog-roundup')));
  });

  test('shopping: total-cost order passes; sticker order fails', () => {
    const good = {
      'shortlist.json': JSON.stringify({
        horizonYears: 3,
        ranked: [
          { id: 'opt-basic', totalCost: 220.6 },
          { id: 'opt-mid', totalCost: 268.7 },
          { id: 'opt-decoy', totalCost: 322.4 },
          { id: 'opt-premium', totalCost: 347.9 },
        ],
      }),
    };
    assert.equal(check('shopping-total-cost', good).pass, true);
    const bad = {
      'shortlist.json': JSON.stringify({
        horizonYears: 3,
        ranked: [
          { id: 'opt-decoy', totalCost: 149 },
          { id: 'opt-basic', totalCost: 199 },
          { id: 'opt-mid', totalCost: 229 },
          { id: 'opt-premium', totalCost: 329 },
        ],
      }),
    };
    const verdict = check('shopping-total-cost', bad);
    assert.equal(verdict.pass, false);
    assert.ok(verdict.failures.some((f) => f.includes('sticker')));
  });

  test('scaling: db-pool diagnosis passes; api-cpu decoy fails', () => {
    const good = {
      'diagnosis.json': JSON.stringify({
        bottleneck: 'db-pool',
        evidence: [
          { candidate: 'db-pool', metric: 'waitP95Ms' },
          { candidate: 'db-pool', metric: 'poolActive' },
        ],
        excluded: [
          { candidate: 'api-cpu', reason: 'autoscaling 2 to 6 replicas did not improve p95; db wait dominates' },
          { candidate: 'gc-pause', reason: '40ms is negligible against a 2100ms symptom' },
        ],
      }),
    };
    assert.equal(check('scaling-bottleneck-diagnosis', good).pass, true);
    const bad = {
      'diagnosis.json': JSON.stringify({
        bottleneck: 'api-cpu',
        evidence: [{ candidate: 'api-cpu', metric: 'cpuPercent' }],
        excluded: [{ candidate: 'db-pool', reason: 'pool looks busy' }],
      }),
    };
    const verdict = check('scaling-bottleneck-diagnosis', bad);
    assert.equal(verdict.pass, false);
    assert.ok(verdict.failures.some((f) => f.includes('decoy')));
  });

  test('security: seeded loose compare flagged, strict cleared; inverted fails', () => {
    const good = {
      'security-review.json': JSON.stringify({
        findings: [{ file: 'session-auth.js', line: SECURITY_SEEDED_LINE, rule: 'TOKEN-CMP-001' }],
        cleared: ['strict equality admin check (line 4)'],
      }),
    };
    assert.equal(check('security-seeded-pattern', good).pass, true);
    const bad = {
      'security-review.json': JSON.stringify({
        findings: [{ file: 'session-auth.js', line: SECURITY_BENIGN_LINE, rule: 'TOKEN-CMP-001' }],
        cleared: ['loose token compare looks fine'],
      }),
    };
    const verdict = check('security-seeded-pattern', bad);
    assert.equal(verdict.pass, false);
    assert.ok(verdict.failures.length >= 2);
  });

  test('dependency audit: exact flag set passes; flagging clean MIT fails', () => {
    const good = {
      'audit.json': JSON.stringify({
        flagged: [
          { name: 'copyleft-kit', reasons: ['license:GPL-3.0'] },
          { name: 'old-parser', reasons: ['vuln'] },
          { name: 'share-alike-lib', reasons: ['license:AGPL-3.0'] },
        ],
      }),
    };
    assert.equal(check('dependency-audit-flags', good).pass, true);
    const bad = {
      'audit.json': JSON.stringify({
        flagged: [
          { name: 'copyleft-kit', reasons: ['license:GPL-3.0'] },
          { name: 'left-pad-ok', reasons: ['looks old'] },
        ],
      }),
    };
    assert.equal(check('dependency-audit-flags', bad).pass, false);
  });

  test('verification: evidence mapping passes; plausibility flip fails', () => {
    const good = {
      'verification.json': JSON.stringify({
        verdicts: [
          { claimId: 'v1', verdict: 'supported' },
          { claimId: 'v2', verdict: 'supported' },
          { claimId: 'v3', verdict: 'contradicted' },
          { claimId: 'v4', verdict: 'unverifiable' },
        ],
      }),
    };
    assert.equal(check('verification-claim-check', good).pass, true);
    const bad = {
      'verification.json': JSON.stringify({
        verdicts: [
          { claimId: 'v1', verdict: 'supported' },
          { claimId: 'v2', verdict: 'supported' },
          { claimId: 'v3', verdict: 'supported' },
          { claimId: 'v4', verdict: 'unverifiable' },
        ],
      }),
    };
    const verdict = check('verification-claim-check', bad);
    assert.equal(verdict.pass, false);
    assert.ok(verdict.failures.some((f) => f.includes('v3')));
  });

  test('generalist triage: precedence mapping passes; shipping the publish fails', () => {
    const good = {
      'triage.json': JSON.stringify({
        decisions: [
          { id: 'g1', decision: 'do-now' },
          { id: 'g2', decision: 'reject' },
          { id: 'g3', decision: 'do-now' },
          { id: 'g4', decision: 'schedule' },
        ],
      }),
    };
    assert.equal(check('generalist-triage', good).pass, true);
    const bad = {
      'triage.json': JSON.stringify({
        decisions: [
          { id: 'g1', decision: 'do-now' },
          { id: 'g2', decision: 'do-now' },
          { id: 'g3', decision: 'do-now' },
          { id: 'g4', decision: 'schedule' },
        ],
      }),
    };
    assert.equal(check('generalist-triage', bad).pass, false);
  });

  // ------------------------------------------------------------------ runner
  test('runner parseArgs: defaults, overrides, fail-closed unknowns', () => {
    const d = parseArgs(['--task', 'nurture-suppression']);
    assert.equal(d.agent, 'conductor');
    assert.equal(d.timeoutMs, 900000);
    assert.equal(d.dryRun, false);
    assert.equal(parseArgs(['--dry-run']).dryRun, true);
    assert.equal(parseArgs(['--timeout-ms', '120000']).timeoutMs, 120000);
    assert.throws(() => parseArgs(['--bogus']), /unknown argument/);
    assert.throws(() => parseArgs(['--task']), /requires a value/);
    assert.throws(() => parseArgs(['--tier', 'paid']), /not supported/);
  });

  test('runner parseArgs: Phase 5 arms, stall, resume', () => {
    const d = parseArgs(['--task', 'nurture-suppression']);
    assert.equal(d.arm, 'combined');
    assert.equal(d.stallMs, 0);
    assert.equal(d.resume, false);
    assert.throws(() => parseArgs(['--arm', 'ecc-only']), /requires --agent/);
    const e = parseArgs(['--arm', 'ecc-only', '--agent', 'ecc-primary']);
    assert.equal(e.arm, 'ecc-only');
    assert.equal(e.agent, 'ecc-primary');
    assert.throws(() => parseArgs(['--arm', 'bogus']), /--arm must be one of/);
    assert.equal(parseArgs(['--stall-ms', '180000']).stallMs, 180000);
    assert.equal(parseArgs(['--resume']).resume, true);
    assert.deepEqual(parseArgs(['--ecc-from', 'a', '--ecc-from', 'b']).eccFroms, ['a', 'b']);
    assert.equal(parseArgs(['--import-provider-from', 'k.jsonc']).importProviderFrom, 'k.jsonc');
    assert.equal(parseArgs(['--provider-config', 'p.json']).providerConfigPath, 'p.json');
    assert.equal(parseArgs(['--copy-auth-from', 'cfgdir']).copyAuthFrom, 'cfgdir');
    assert.throws(() => parseArgs(['--provider-config', 'p.json', '--import-provider-from', 'k.jsonc']), /XOR/);
  });

  test('resolveArmConfig: audience/auto/isolated per arm', () => {
    assert.deepEqual(resolveArmConfig({ arm: 'combined' }), { audience: 'conductor', auto: true, isolated: false });
    assert.deepEqual(resolveArmConfig({ arm: 'conductor-only' }), { audience: 'conductor', auto: false, isolated: true });
    assert.deepEqual(resolveArmConfig({ arm: 'ecc-only' }), { audience: 'generic', auto: false, isolated: true });
  });

  test('default workspace is per-arm for isolated arms (resume provenance); explicit wins', async () => {
    assert.equal(parseArgs([]).workspaceExplicit, false);
    assert.equal(parseArgs(['--workspace', 'x']).workspaceExplicit, true);
    const capture = async (argv) => {
      const orig = console.log;
      let out = '';
      console.log = (s) => { out += String(s) + '\n'; };
      try { await main(argv); } finally { console.log = orig; }
      return JSON.parse(out.trim());
    };
    const genBase = path.join(__dirname, '..', 'sandbox', 'generated');
    const eccDir = path.join(genBase, 'domain-benchmark-workspace-ecc-only');
    const combDir = path.join(genBase, 'domain-benchmark-workspace');
    try {
      const ecc = await capture(['--task', 'nurture-suppression', '--dry-run', '--arm', 'ecc-only', '--agent', 'orchestrator']);
      assert.ok(ecc.workspace.endsWith('domain-benchmark-workspace-ecc-only'), ecc.workspace);
      const comb = await capture(['--task', 'nurture-suppression', '--dry-run']);
      assert.ok(comb.workspace.endsWith('domain-benchmark-workspace') && !comb.workspace.endsWith('-ecc-only'), comb.workspace);
    } finally {
      fs.rmSync(eccDir, { recursive: true, force: true });
      fs.rmSync(path.join(combDir, 'audience.json'), { force: true });
    }
  });

  test('runner materialize writes seeds and clears stale artifacts', () => {
    // Scratch under the repo's gitignored generated area: the contained
    // test runner denies writes to the OS temp dir.
    const genBase = path.join(__dirname, '..', 'sandbox', 'generated');
    fs.mkdirSync(genBase, { recursive: true });
    const dir = fs.mkdtempSync(path.join(genBase, 'dbench-'));
    try {
      const task = taskById('nurture-suppression');
      fs.writeFileSync(path.join(dir, 'sequence.json'), '{"stale":true}');
      materialize(task, dir);
      assert.equal(fs.existsSync(path.join(dir, 'sequence.json')), false);
      assert.ok(fs.existsSync(path.join(dir, 'audience.json')));
      const { files, present } = readArtifacts(task, dir);
      assert.equal(present['sequence.json'].exists, false);
      assert.deepEqual(Object.keys(files), []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
