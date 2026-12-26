'use strict';

// End-to-end offline demonstration of the primary runtime's autonomous
// orchestration: artifact-bound handoffs, dependent-task gating, bounded
// correction, automatic alternative-agent reassignment and independent
// evidence-backed acceptance.
//
// Every result here is SYNTHETIC. The mock adapter is deterministic and makes no
// model call, so nothing in this file demonstrates premium real-model
// engineering performance.

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const runtime = require('../src/core/runtime');
const ledgerModule = require('../src/core/ledger');
const handoffContract = require('../src/core/handoff-contract');
const sopVerification = require('../src/core/sop-verification');
const sopRegistry = require('../src/core/sop-registry');
const { createMockAdapter } = require('../src/adapters/mock-adapter');

const DIR = path.join(__dirname, '..', 'evidence', 'autonomous-orchestration-test');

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

let seq = 0;
function run(overrides = {}) {
  const runId = overrides.runId || `auto-${++seq}`;
  return runtime.runWorkflow({
    runId,
    text: overrides.text || 'implement a small parser function',
    policy: BASE_POLICY,
    ledgerDir: DIR,
    adapterFactory: overrides.adapterFactory || (() => createMockAdapter({ scenarioMap: overrides.scenarioMap || {} })),
    candidateHash: 'candidate-A',
    budgets: { maxAttempts: 2, maxCorrections: 2, ...(overrides.budgets || {}) },
    agents: overrides.agents,
    maxReassignments: overrides.maxReassignments,
    agentEvidence: overrides.agentEvidence
  });
}

function events(runId) {
  return ledgerModule.createLedger({ dir: DIR, runId }).load().events.map((e) => e.ev);
}

describe('autonomous orchestration (synthetic)', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('records an artifact-bound handoff for every accepted step', async () => {
    const r = await run({ runId: 'handoff-every-step' });
    assert.equal(r.outcome, 'accepted', JSON.stringify(r.reasons));
    const recorded = events('handoff-every-step').filter((e) => e.type === 'step_handoff_recorded');
    assert.equal(recorded.length, r.steps.length);
    for (const e of recorded) {
      assert.match(e.digest, /^[0-9a-f]{64}$/);
      assert.ok(e.artifacts >= 1);
    }
  });

  it('delivers the inherited handoff to the dependent step', async () => {
    const seen = [];
    const inner = createMockAdapter({ scenarioMap: {} });
    const adapter = {
      id: 'capturing',
      capabilities: () => inner.capabilities(),
      invocations: () => inner.invocations(),
      execute: (req) => {
        seen.push({ stepId: req.identity.stepId, handoff: req.inputs.handoff });
        return inner.execute(req);
      }
    };
    const r = await run({ runId: 'handoff-inherited', adapterFactory: () => adapter });
    assert.equal(r.outcome, 'accepted', JSON.stringify(r.reasons));
    const verifier = seen.find((s) => s.stepId === 'v1');
    assert.ok(verifier, 'verifier was not dispatched');
    assert.equal(verifier.handoff.producerCount, 1);
    assert.ok(verifier.handoff.deliverables.length >= 1);
    assert.ok(verifier.handoff.artifacts.length >= 1);
  });

  it('reassigns to an alternative agent after a capability failure', async () => {
    const r = await run({
      runId: 'reassign-ok',
      scenarioMap: { s1: 'unrecoverable_failure' },
      agents: AGENTS,
      maxReassignments: 1,
      budgets: { calls: 20 }
    });
    assert.equal(r.outcome, 'accepted', JSON.stringify(r.reasons));
    const reassigned = events('reassign-ok').filter((e) => e.type === 'step_reassigned');
    assert.equal(reassigned.length, 1);
    assert.equal(reassigned[0].failureClass, 'capability');
    assert.notEqual(reassigned[0].to, reassigned[0].from);
    assert.ok(r.reasons.some((x) => x.includes('reassigned')));
  });

  it('preserves aggregate consumption across reassignment', async () => {
    const r = await run({
      runId: 'reassign-budget',
      scenarioMap: { s1: 'unrecoverable_failure' },
      agents: AGENTS,
      maxReassignments: 1,
      budgets: { calls: 20 }
    });
    assert.equal(r.outcome, 'accepted', JSON.stringify(r.reasons));
    // The failed dispatch and the corrected dispatch both count: reassignment
    // created no budget and reset no counter.
    assert.ok(r.metrics.simulatedExecutionCalls >= 4, `calls=${r.metrics.simulatedExecutionCalls}`);
  });

  it('fails closed with a precise blocker when no qualified alternative exists', async () => {
    const r = await run({
      runId: 'reassign-none',
      scenarioMap: { s1: 'unrecoverable_failure' },
      agents: [AGENTS[0]],
      maxReassignments: 1,
      budgets: { calls: 20 }
    });
    assert.equal(r.outcome, 'failed');
    assert.ok(
      r.reasons.some((x) => x.includes('no qualified alternative')),
      JSON.stringify(r.reasons)
    );
    assert.equal(events('reassign-none').filter((e) => e.type === 'step_reassigned').length, 0);
  });

  it('does not reassign an authorization denial', async () => {
    const r = await run({
      runId: 'reassign-denied',
      scenarioMap: { s1: 'permission_denial' },
      agents: AGENTS,
      maxReassignments: 1,
      budgets: { calls: 20 }
    });
    assert.equal(r.outcome, 'blocked');
    assert.equal(events('reassign-denied').filter((e) => e.type === 'step_reassigned').length, 0);
  });

  it('rejects an artifact-integrity failure instead of accepting it', async () => {
    const r = await run({ runId: 'integrity-reject', scenarioMap: { s1: 'invalid_evidence' } });
    assert.notEqual(r.outcome, 'accepted');
    assert.equal(r.outcome, 'rejected');
  });

  it('blocks a dependent step when the producer handoff is missing', async () => {
    // A handoff that never reaches the map is indistinguishable from one that was
    // never produced; the dependent gate must refuse rather than proceed.
    const v = handoffContract.validateHandoff({ handoff: null, producedArtifacts: [] });
    assert.equal(v.ok, false);
    assert.equal(v.code, 'HANDOFF_MISSING');
  });

  it('blocks a dependent step until the producer handoff validates', () => {
    // The gate the runtime applies before dispatching a dependent step, driven
    // with the exact `expected` shape runtime.js passes.
    const content = 'module.exports = function parse(s) { return s; };\n';
    const produced = [{ id: 's1:artifact:0', claimType: 'artifact_produced', contentHash: handoffContract.sha256(content), content, candidateHash: 'candidate-A' }];
    const handoff = handoffContract.buildHandoff({
      runId: 'gate-1',
      stepId: 's1',
      attempt: 1,
      role: 'Builder',
      leadershipRole: 'Builder',
      objective: 'implement a small parser function',
      acceptanceRequirements: ['parser returns its input'],
      deliverables: ['src/parse.js'],
      artifacts: produced,
      dependencies: [],
      verification: ['test executed'],
      evidenceRefs: ['evidence/s1'],
      candidateHash: 'candidate-A'
    });
    const expected = { runId: 'gate-1', stepId: 's1', candidateHash: 'candidate-A', verifyBytes: true };

    const valid = handoffContract.validateHandoff({ handoff, expected, producedArtifacts: produced });
    assert.equal(valid.ok, true, valid.code);

    // Bytes that no longer hash to the declared digest: the dependent step is
    // blocked and the failure is terminal, not retried.
    const tampered = [{ ...produced[0], content: `${content}// injected\n` }];
    const tamper = handoffContract.validateHandoff({ handoff, expected, producedArtifacts: tampered });
    assert.equal(tamper.ok, false);
    assert.equal(tamper.code, 'HANDOFF_ARTIFACT_TAMPERED');

    // A structurally incomplete handoff is returned to the producer instead.
    const { limitations, ...partial } = handoff;
    const incomplete = handoffContract.validateHandoff({ handoff: partial, expected, producedArtifacts: produced });
    assert.equal(incomplete.ok, false);
    assert.equal(incomplete.code, 'HANDOFF_INCOMPLETE');
    assert.ok(incomplete.missing.includes('limitations'));
  });

  it('returns a structural handoff gap to bounded correction, not to rejection', () => {
    // Structural gaps are correctable; artifact-integrity gaps are terminal. The
    // runtime routes on exactly this prefix, so it is asserted here.
    const structural = handoffContract.validateHandoff({ handoff: { taskIdentity: {} }, producedArtifacts: [] });
    assert.equal(structural.code, 'HANDOFF_INCOMPLETE');
    assert.equal(structural.code.startsWith('HANDOFF_ARTIFACT_'), false);
    const missing = handoffContract.validateHandoff({ handoff: null, producedArtifacts: [] });
    assert.equal(missing.code, 'HANDOFF_MISSING');
    assert.equal(missing.code.startsWith('HANDOFF_ARTIFACT_'), false);
  });

  it('refuses a reviewer attestation that covers nothing', () => {
    const sop = sopRegistry.getSop('SOP-BACKEND-001');
    assert.ok(sop, 'SOP-BACKEND-001 is not registered');
    const derived = sopVerification.deriveFacts({
      sop,
      contract: { skills: [] },
      artifacts: [],
      accountability: null,
      reviewAttestation: { role: 'Reviewer', verdict: 'accept', candidateHash: 'candidate-A', covers: [] },
      producerRole: 'Builder',
      candidateHash: 'candidate-A',
      outcome: 'succeeded'
    });
    assert.equal(derived.review.ok, true);
    assert.deepEqual(derived.facts.stages, []);
    assert.deepEqual(derived.facts.quality, []);
    assert.deepEqual(derived.facts.acceptance, []);
    const verdict = sopRegistry.enforceFullSop({ sop, facts: derived.facts, requireReview: true });
    assert.equal(verdict.ok, false);
    // An attestation that covers nothing satisfies nothing: the uncovered
    // mandatory fields are reported as missing requirements, not deferred.
    assert.ok(verdict.missing.length > 0, JSON.stringify(verdict));
    assert.deepEqual(verdict.pendingReview, []);
  });

  it('refuses self-approval as independent review', () => {
    const v = sopVerification.reviewIsIndependent({
      attestation: { role: 'Builder', verdict: 'accept', candidateHash: 'candidate-A' },
      producerRole: 'Builder',
      candidateHash: 'candidate-A'
    });
    assert.equal(v.ok, false);
    assert.equal(v.code, 'REVIEW_SELF_APPROVAL');
  });

  it('accepts only with independent evidence behind the whole workflow', async () => {
    const r = await run({ runId: 'accept-e2e' });
    assert.equal(r.outcome, 'accepted', JSON.stringify(r.reasons));
    const evs = events('accept-e2e');
    assert.ok(evs.some((e) => e.type === 'run_created'));
    assert.ok(evs.some((e) => e.type === 'step_contract_assembled'));
    assert.ok(evs.some((e) => e.type === 'step_sop_enforced'));
    assert.ok(evs.some((e) => e.type === 'step_handoff_recorded'));
    assert.ok(evs.some((e) => e.type === 'run_finished' && e.outcome === 'accepted'));
  });
});
