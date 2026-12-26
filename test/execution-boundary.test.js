'use strict';

// Execution-boundary integration: the gaps Kilo identified between orchestration
// metadata and the actual adapter/transport boundary.
//
// Every result here is SYNTHETIC. The transports are deterministic fixtures and
// make no model call, so nothing in this file demonstrates premium real-model
// engineering performance.

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const runtime = require('../src/core/runtime');
const ledgerModule = require('../src/core/ledger');
const scheduler = require('../src/core/scheduler');
const handoffContract = require('../src/core/handoff-contract');
const sopVerification = require('../src/core/sop-verification');
const { sha256 } = require('../src/core/canonical');
const { createKiloAdapter } = require('../src/adapters/kilo-adapter');
const { createMockAdapter } = require('../src/adapters/mock-adapter');

const DIR = path.join(__dirname, '..', 'evidence', 'execution-boundary-test');
const MODEL = 'omniroute/gemini/gemini-3.1-flash-lite';
const PROVIDER = 'omniroute';
const PROVENANCE = { source: 'test-snapshot', verifiedAt: new Date().toISOString(), maxAgeMs: 3600000 };
const ENV = { CONDUCTOR_BACKEND: 'kilo' };
const TEXT = 'implement a small parser function';

const BASE_POLICY = {
  version: 'beta-0.2a-v1',
  denyByDefault: true,
  roleAuthority: {
    Conductor: ['delegate', 'authorize', 'recover', 'compose_team', 'accept'],
    Scout: ['discover', 'read_synthetic'],
    Architect: ['plan', 'define_criteria'],
    Builder: ['implement_synthetic'],
    Verifier: ['verify', 'negative_control'],
    Reviewer: ['review', 'reject'],
    Security: ['evaluate_policy', 'protect_boundary']
  },
  allowedResources: ['beta-0.2a/synthetic/**'],
  prohibitedOperations: ['network', 'child_process', 'live_agent', 'provider_call', 'credential_access', 'policy_modification'],
  immutable: true
};

const AGENTS = [
  { id: 'agent-strong', toolCalling: 'reliable', reasoning: 'high', contextTokens: 200000, structuredOutput: 'reliable', coding: 'high', errorRecovery: 'strong' },
  { id: 'agent-mid', toolCalling: 'reliable', reasoning: 'medium', contextTokens: 128000, structuredOutput: 'reliable', coding: 'medium', errorRecovery: 'strong' }
];

const OK_EVENTS = [
  { type: 'tool_use', part: { tool: 'bash', state: { input: { command: 'npm test' }, output: 'ok 12 tests passed' } }, timestamp: 1 },
  { type: 'text', part: { text: 'REVIEW: ACCEPT\nproduced the assigned output' }, timestamp: 2 },
  { type: 'step_finish', part: { tokens: { input: 10, output: 5 }, cost: 0 }, timestamp: 3 }
];

// A transport that records every request and fails the first dispatch only.
function capturingTransport({ failFirst = false } = {}) {
  const calls = [];
  return {
    id: 'kilo',
    calls,
    async run(request) {
      calls.push(request);
      if (failFirst && calls.length === 1) return { exitCode: 1, events: [] };
      return { exitCode: 0, events: OK_EVENTS };
    }
  };
}

function kiloFactory(transport) {
  return () => createKiloAdapter({
    transport,
    model: MODEL,
    provider: PROVIDER,
    zeroCostModels: [MODEL],
    zeroCostProvenance: PROVENANCE,
    env: ENV
  });
}

let seq = 0;
function run(over = {}) {
  return runtime.runWorkflow({
    runId: over.runId || `xb-${++seq}`,
    text: over.text || TEXT,
    policy: BASE_POLICY,
    ledgerDir: DIR,
    adapterFactory: over.adapterFactory || (() => createMockAdapter({ scenarioMap: over.scenarioMap || {} })),
    candidateHash: over.candidateHash || 'candidate-A',
    budgets: over.budgets || { maxAttempts: 2, maxCorrections: 2 },
    agents: over.agents,
    maxReassignments: over.maxReassignments,
    agentEvidence: over.agentEvidence
  });
}

const events = (runId) => ledgerModule.createLedger({ dir: DIR, runId }).load().events.map((e) => e.ev);

describe('execution boundary (synthetic)', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('dispatches the reassigned agent to the transport, not just the metadata', async () => {
    const transport = capturingTransport({ failFirst: true });
    const r = await run({
      runId: 'xb-reassign-transport',
      adapterFactory: kiloFactory(transport),
      agents: AGENTS,
      maxReassignments: 1,
      budgets: { maxAttempts: 2, maxCorrections: 2, calls: 20 }
    });
    assert.equal(r.outcome, 'accepted', JSON.stringify(r.reasons));

    // The transport saw two dispatches for the same planned step: the failed
    // agent, then the alternative. The agent identity changed at the boundary.
    const s1 = transport.calls.filter((c) => c.role === 'Builder');
    assert.ok(s1.length >= 2, `builder dispatches: ${s1.length}`);
    assert.equal(s1[0].agent, 'agent-strong');
    assert.equal(s1[1].agent, 'agent-mid');
    assert.notEqual(s1[0].agent, s1[1].agent);

    // The orchestration record agrees with what the transport actually received.
    const reassigned = events('xb-reassign-transport').filter((e) => e.type === 'step_reassigned');
    assert.equal(reassigned.length, 1);
    assert.equal(reassigned[0].from, 'agent-strong');
    assert.equal(reassigned[0].to, 'agent-mid');
  });

  it('carries the producer artifact identity into the dependent transport request', async () => {
    const transport = capturingTransport();
    const r = await run({
      runId: 'xb-handoff-transport',
      adapterFactory: kiloFactory(transport),
      budgets: { maxAttempts: 2, maxCorrections: 2, calls: 20 }
    });
    assert.equal(r.outcome, 'accepted', JSON.stringify(r.reasons));

    const recorded = events('xb-handoff-transport').filter((e) => e.type === 'step_handoff_recorded');
    assert.ok(recorded.length >= 1);

    // The dependent dispatch is the one that is not the first builder call.
    const dependent = transport.calls.find((c) => c.role !== 'Builder');
    assert.ok(dependent, 'no dependent dispatch reached the transport');
    assert.match(dependent.task, /## INHERITED UPSTREAM HANDOFF/);
    assert.match(dependent.task, /inherited-artifact: id=/);
    assert.match(dependent.task, /sha256=[0-9a-f]{64}/);
    assert.match(dependent.task, /handoff-producers: 1/);
  });

  it('rejects a favourable reviewer with complete coverage but no observed evidence', () => {
    const sop = require('../src/core/sop-registry').getSop('SOP-REVIEW-001');
    const derived = sopVerification.deriveFacts({
      sop,
      contract: { skills: [] },
      artifacts: [],
      accountability: null,
      reviewAttestation: {
        role: 'Reviewer',
        verdict: 'accept',
        candidateHash: 'candidate-A',
        verificationId: 'Reviewer:r1:1',
        covers: [...sop.acceptanceCriteria, ...sop.qualityRequirements, ...sop.executionStages]
      },
      reviewEvidence: [],
      evidenceBinding: { runId: 'xb-1', stepId: 'r1', attempt: 1 },
      producerRole: 'Builder',
      candidateHash: 'candidate-A',
      outcome: 'succeeded'
    });
    assert.equal(derived.review.ok, true, 'the reviewer is independent and bound to the candidate');
    assert.equal(derived.support.ok, false);
    assert.equal(derived.support.code, 'REVIEW_EVIDENCE_MISSING');
    // Nothing the reviewer claimed may be counted as satisfied.
    assert.deepEqual(derived.facts.stages, []);
    assert.deepEqual(derived.facts.quality, []);
    assert.deepEqual(derived.facts.acceptance, []);
    const verdict = require('../src/core/sop-registry').enforceFullSop({ sop, facts: derived.facts, requireReview: true });
    assert.equal(verdict.ok, false);
    assert.ok(verdict.missing.length > 0);
  });

  it('rejects evidence observed on a different execution attempt', () => {
    const attestation = {
      role: 'Reviewer',
      verdict: 'accept',
      candidateHash: 'candidate-A',
      verificationId: 'Reviewer:r1:1',
      covers: ['disposition cites evidence']
    };
    const stale = [{
      id: 'art-r1-text',
      runId: 'xb-1',
      stepId: 'r1',
      candidateHash: 'candidate-A',
      attempt: 1,
      verificationId: 'Reviewer:r1:1',
      claimType: 'artifact_produced',
      contentHash: sha256('attempt-1-output')
    }];
    const sameAttempt = sopVerification.reviewEvidenceSupported({
      attestation,
      reviewEvidence: stale,
      expected: { runId: 'xb-1', stepId: 'r1', candidateHash: 'candidate-A', attempt: 1 }
    });
    assert.equal(sameAttempt.ok, true, sameAttempt.code);

    const laterAttempt = sopVerification.reviewEvidenceSupported({
      attestation,
      reviewEvidence: stale,
      expected: { runId: 'xb-1', stepId: 'r1', candidateHash: 'candidate-A', attempt: 2 }
    });
    assert.equal(laterAttempt.ok, false);
    assert.equal(laterAttempt.code, 'REVIEW_EVIDENCE_UNSUPPORTED');
    assert.deepEqual(laterAttempt.unsupported, ['disposition cites evidence']);
  });

  it('rejects evidence bound to a different candidate or verification identity', () => {
    const attestation = { role: 'Reviewer', verdict: 'accept', candidateHash: 'candidate-A', verificationId: 'Reviewer:r1:1', covers: ['disposition cites evidence'] };
    const record = [{ id: 'a', runId: 'xb-1', stepId: 'r1', candidateHash: 'candidate-B', attempt: 1, verificationId: 'Reviewer:r1:1', contentHash: sha256('x') }];
    const wrongCandidate = sopVerification.reviewEvidenceSupported({ attestation, reviewEvidence: record, expected: { runId: 'xb-1', candidateHash: 'candidate-A', attempt: 1 } });
    assert.equal(wrongCandidate.ok, false);

    const wrongVerification = sopVerification.reviewEvidenceSupported({
      attestation,
      reviewEvidence: [{ ...record[0], candidateHash: 'candidate-A', verificationId: 'Reviewer:r9:1' }],
      expected: { runId: 'xb-1', candidateHash: 'candidate-A', attempt: 1 }
    });
    assert.equal(wrongVerification.ok, false);
  });

  it('reverifies artifact bytes for a terminal step with no downstream dependency', async () => {
    // A single-step workflow has no dependent to gate it, so the terminal
    // artifact-integrity check must still run before final acceptance.
    const r = await run({ runId: 'xb-terminal-integrity', scenarioMap: { s1: 'invalid_evidence' } });
    assert.notEqual(r.outcome, 'accepted');
    assert.equal(r.outcome, 'rejected');
  });

  it('recovers a persisted handoff in a fresh runtime instance without repeating the step', async () => {
    const runId = 'xb-resume';
    const inputHash = sha256(`${TEXT}|candidate-A`);
    const key = scheduler.idempotencyKey({ runId, stepId: 's1', inputHash, attempt: 1 });

    const content = 'candidate-output-impl-candidate-A';
    const artifacts = [{
      id: 'art-s1-impl',
      claimType: 'artifact_produced',
      claimKey: 'key-impl',
      kind: 'content',
      content,
      contentHash: sha256(content),
      producedByIdentityHash: 'Builder:s1:1',
      candidateHash: 'candidate-A'
    }];
    const handoff = handoffContract.buildHandoff({
      runId,
      stepId: 's1',
      attempt: 1,
      role: 'Builder',
      leadershipRole: 'Builder',
      sopId: 'SOP-BACKEND-001',
      objective: TEXT,
      acceptanceRequirements: ['parser returns its input'],
      deliverables: ['src/parse.js'],
      artifacts,
      dependencies: [],
      verification: ['test executed'],
      evidenceRefs: ['art-s1-impl'],
      candidateHash: 'candidate-A',
      agentId: 'agent-strong'
    });

    // Persisted state of a run interrupted after s1 completed.
    const l = ledgerModule.createLedger({ dir: DIR, runId });
    l.append({ type: 'run_created', runId, intentHash: sha256(TEXT), candidateHash: 'candidate-A', policyHash: require('../src/core/policy').hashPolicy(BASE_POLICY), budgetsHash: sha256(require('../src/core/canonical').canonical({ maxAttempts: 2, maxCorrections: 2 })) });
    l.append({ type: 'step_started', stepId: 's1', role: 'Builder', dependsOn: [] });
    l.append({ type: 'step_handoff_recorded', stepId: 's1', digest: handoff.digest, artifacts: 1 });
    l.append({ type: 'step_succeeded', stepId: 's1', consumptionMs: 10, consumptionTokens: 100 });
    l.markCompleted(key, { stepId: 's1', dispatchAttempt: 1, artifacts, claims: [{ id: 'claim-s1', claimType: 'artifact_produced', claimKey: 'key-impl', evidenceIds: ['art-s1-impl'] }], handoff });

    const r = await run({ runId, budgets: { maxAttempts: 2, maxCorrections: 2 } });
    assert.equal(r.outcome, 'accepted', JSON.stringify(r.reasons));

    const evs = events(runId);
    assert.equal(evs.filter((e) => e.type === 'step_handoff_recovered').length, 1);
    // The completed step was not dispatched again.
    assert.equal(evs.filter((e) => e.type === 'step_started' && e.stepId === 's1').length, 1);
  });

  it('fails closed when the recovered handoff bytes no longer match', async () => {
    const runId = 'xb-resume-tampered';
    const inputHash = sha256(`${TEXT}|candidate-A`);
    const key = scheduler.idempotencyKey({ runId, stepId: 's1', inputHash, attempt: 1 });
    const content = 'candidate-output-impl-candidate-A';
    const artifacts = [{ id: 'art-s1-impl', claimType: 'artifact_produced', claimKey: 'key-impl', kind: 'content', content, contentHash: sha256(content), producedByIdentityHash: 'Builder:s1:1', candidateHash: 'candidate-A' }];
    const handoff = handoffContract.buildHandoff({
      runId, stepId: 's1', attempt: 1, role: 'Builder', leadershipRole: 'Builder', sopId: 'SOP-BACKEND-001',
      objective: TEXT, acceptanceRequirements: ['parser returns its input'], deliverables: ['src/parse.js'],
      artifacts, dependencies: [], verification: ['test executed'], evidenceRefs: ['art-s1-impl'],
      candidateHash: 'candidate-A', agentId: 'agent-strong'
    });
    const l = ledgerModule.createLedger({ dir: DIR, runId });
    l.append({ type: 'run_created', runId, intentHash: sha256(TEXT), candidateHash: 'candidate-A', policyHash: require('../src/core/policy').hashPolicy(BASE_POLICY), budgetsHash: sha256(require('../src/core/canonical').canonical({ maxAttempts: 2, maxCorrections: 2 })) });
    l.append({ type: 'step_started', stepId: 's1', role: 'Builder', dependsOn: [] });
    l.append({ type: 'step_succeeded', stepId: 's1', consumptionMs: 10, consumptionTokens: 100 });
    // The persisted bytes were altered after the handoff was recorded.
    l.markCompleted(key, { stepId: 's1', dispatchAttempt: 1, artifacts: [{ ...artifacts[0], content: `${content}// injected\n` }], claims: [], handoff });

    const r = await run({ runId, budgets: { maxAttempts: 2, maxCorrections: 2 } });
    assert.notEqual(r.outcome, 'accepted');
    assert.equal(r.outcome, 'rejected');
    assert.ok(r.reasons.some((x) => x.includes('HANDOFF_ARTIFACT_TAMPERED')), JSON.stringify(r.reasons));
  });

  it('refuses the eleventh dispatch before it reaches the transport', async () => {
    const runId = 'xb-eleven';
    const l = ledgerModule.createLedger({ dir: DIR, runId });
    l.append({ type: 'run_created', runId, intentHash: sha256(TEXT), candidateHash: 'candidate-A', policyHash: require('../src/core/policy').hashPolicy(BASE_POLICY), budgetsHash: sha256(require('../src/core/canonical').canonical({ maxAttempts: 2, maxCorrections: 2, calls: 10 })) });
    for (let i = 0; i < 10; i++) {
      l.append({ type: 'step_started', stepId: `prior-${i}`, role: 'Builder', dependsOn: [] });
      l.append({ type: 'step_interrupted', stepId: `prior-${i}`, consumptionMs: 1, consumptionTokens: 1 });
    }

    const transport = capturingTransport();
    const r = await run({
      runId,
      adapterFactory: kiloFactory(transport),
      agents: AGENTS,
      maxReassignments: 1,
      budgets: { maxAttempts: 2, maxCorrections: 2, calls: 10 }
    });
    assert.equal(r.outcome, 'blocked');
    assert.equal(transport.calls.length, 0, 'a dispatch reached the transport past the aggregate ceiling');
    assert.equal(r.metrics.simulatedExecutionCalls, 0);
    assert.ok(r.reasons.some((x) => /call budget exhausted/.test(x)), JSON.stringify(r.reasons));
  });

  it('does not reset aggregate consumption across reassignment', async () => {
    const transport = capturingTransport({ failFirst: true });
    const r = await run({
      runId: 'xb-reassign-cumulative',
      adapterFactory: kiloFactory(transport),
      agents: AGENTS,
      maxReassignments: 1,
      budgets: { maxAttempts: 2, maxCorrections: 2, calls: 20 }
    });
    assert.equal(r.outcome, 'accepted', JSON.stringify(r.reasons));
    const reassigned = events('xb-reassign-cumulative').filter((e) => e.type === 'step_reassigned');
    assert.equal(reassigned.length, 1);
    // Both the failed and the reassigned dispatch count against the same ceiling.
    assert.ok(r.metrics.simulatedExecutionCalls >= 2, `calls=${r.metrics.simulatedExecutionCalls}`);
  });
});
