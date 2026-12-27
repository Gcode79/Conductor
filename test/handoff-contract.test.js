'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const handoff = require('../src/core/handoff-contract');
const { sha256 } = require('../src/core/evidence');

function artifact(id, content, candidateHash = 'candidate-A') {
  return {
    id,
    claimType: 'artifact_produced',
    claimKey: `key-${id}`,
    kind: 'content',
    content,
    contentHash: sha256(content),
    producedByIdentityHash: `Builder:s1:1`,
    candidateHash
  };
}

function validHandoff(overrides = {}) {
  const arts = overrides.artifacts || [artifact('art-1', 'output-1')];
  return handoff.buildHandoff({
    runId: 'run-1',
    stepId: 's1',
    attempt: 1,
    role: 'Builder',
    leadershipRole: 'principal-backend-engineer',
    sopId: 'sop-backend',
    objective: 'implement a parser',
    acceptanceRequirements: ['parses valid input'],
    deliverables: ['parser module'],
    artifacts: arts,
    dependencies: [],
    verification: ['unit test executed'],
    evidenceRefs: arts.map((a) => a.id),
    limitations: [],
    unresolvedFindings: [],
    downstreamRequirements: ['parser to the verifier'],
    candidateHash: 'candidate-A',
    agentId: 'agent-1'
  });
}

describe('artifact-bound handoff contract', () => {
  it('carries every required field', () => {
    const h = validHandoff();
    for (const field of handoff.REQUIRED_FIELDS) {
      assert.notEqual(h[field], undefined, `missing ${field}`);
    }
    assert.equal(h.artifacts.length, 1);
    assert.equal(h.artifacts[0].contentHash, sha256('output-1'));
  });

  it('accepts a complete, candidate-bound handoff', () => {
    const h = validHandoff();
    const v = handoff.validateHandoff({
      handoff: h,
      expected: { runId: 'run-1', stepId: 's1', candidateHash: 'candidate-A' },
      producedArtifacts: [artifact('art-1', 'output-1')]
    });
    assert.equal(v.ok, true, v.code);
    assert.equal(v.code, 'HANDOFF_VALIDATED');
  });

  it('rejects a handoff missing a required field', () => {
    const h = validHandoff();
    const { downstreamRequirements, ...partial } = h;
    const v = handoff.validateHandoff({ handoff: partial, producedArtifacts: [] });
    assert.equal(v.ok, false);
    assert.equal(v.code, 'HANDOFF_INCOMPLETE');
    assert.ok(v.missing.includes('downstreamRequirements'));
  });

  it('rejects a handoff whose descriptive field is empty', () => {
    const h = validHandoff();
    const v = handoff.validateHandoff({ handoff: { ...h, deliverables: [] }, producedArtifacts: [] });
    assert.equal(v.ok, false);
    assert.equal(v.code, 'HANDOFF_FIELD_EMPTY');
  });

  it('rejects a handoff bound to another task', () => {
    const h = validHandoff();
    const v = handoff.validateHandoff({
      handoff: h,
      expected: { runId: 'run-1', stepId: 's9' },
      producedArtifacts: [artifact('art-1', 'output-1')]
    });
    assert.equal(v.ok, false);
    assert.equal(v.code, 'HANDOFF_TASK_MISMATCH');
  });

  it('rejects a stale handoff bound to another candidate', () => {
    const h = validHandoff();
    const v = handoff.validateHandoff({
      handoff: h,
      expected: { runId: 'run-1', stepId: 's1', candidateHash: 'candidate-B' },
      producedArtifacts: [artifact('art-1', 'output-1')]
    });
    assert.equal(v.ok, false);
    assert.equal(v.code, 'HANDOFF_STALE');
  });

  it('rejects an edited handoff whose digest no longer matches its body', () => {
    const h = validHandoff();
    const v = handoff.validateHandoff({
      handoff: { ...h, objective: 'a different objective' },
      expected: { runId: 'run-1', stepId: 's1', candidateHash: 'candidate-A' },
      producedArtifacts: [artifact('art-1', 'output-1')]
    });
    assert.equal(v.ok, false);
    assert.equal(v.code, 'HANDOFF_DIGEST_MISMATCH');
  });

  it('rejects an artifact the producer never produced', () => {
    const h = validHandoff();
    const v = handoff.validateHandoff({
      handoff: h,
      expected: { runId: 'run-1', stepId: 's1', candidateHash: 'candidate-A' },
      producedArtifacts: [artifact('art-other', 'output-1')]
    });
    assert.equal(v.ok, false);
    assert.equal(v.code, 'HANDOFF_ARTIFACT_FABRICATED');
  });

  it('rejects an artifact whose declared hash differs from the produced hash', () => {
    const h = validHandoff();
    const v = handoff.validateHandoff({
      handoff: h,
      expected: { runId: 'run-1', stepId: 's1', candidateHash: 'candidate-A' },
      producedArtifacts: [{ ...artifact('art-1', 'output-1'), contentHash: sha256('tampered') }]
    });
    assert.equal(v.ok, false);
    assert.equal(v.code, 'HANDOFF_ARTIFACT_MISMATCH');
  });

  it('rejects bytes that do not hash to the declared digest when byte verification is requested', () => {
    const h = validHandoff();
    const v = handoff.validateHandoff({
      handoff: h,
      expected: { runId: 'run-1', stepId: 's1', candidateHash: 'candidate-A', verifyBytes: true },
      producedArtifacts: [{ ...artifact('art-1', 'output-1'), content: 'swapped-bytes' }]
    });
    assert.equal(v.ok, false);
    assert.equal(v.code, 'HANDOFF_ARTIFACT_TAMPERED');
  });

  it('inherits validated deliverables and artifact identities downstream', () => {
    const a = validHandoff();
    const b = handoff.buildHandoff({
      runId: 'run-1',
      stepId: 'ar1',
      attempt: 1,
      role: 'Architect',
      leadershipRole: 'principal-software-architect',
      sopId: 'sop-arch',
      objective: 'design the module',
      acceptanceRequirements: ['interfaces defined'],
      deliverables: ['interface contracts'],
      artifacts: [],
      dependencies: ['s1'],
      verification: ['design review'],
      evidenceRefs: [],
      limitations: ['no load testing'],
      unresolvedFindings: [],
      downstreamRequirements: ['contracts to the builder'],
      candidateHash: 'candidate-A'
    });
    const ctx = handoff.inheritContext({ handoffs: [a, b] });
    assert.equal(ctx.producerCount, 2);
    assert.ok(ctx.deliverables.includes('parser module'));
    assert.ok(ctx.deliverables.includes('interface contracts'));
    assert.ok(ctx.downstreamRequirements.includes('parser to the verifier'));
    assert.ok(ctx.limitations === undefined || Array.isArray(ctx.limitations));
    assert.equal(ctx.artifacts.length, 1);
  });
});

it('durable handoffs bind but never retain raw objective text', () => {
  const h = validHandoff();
  assert.equal(h.objective, 'sha256:' + sha256('implement a parser'));
  assert.equal(JSON.stringify(h).includes('implement a parser'), false);
  assert.equal(handoff.validateHandoff({
    handoff: h, expected: { objectiveDigest: sha256('implement a parser') },
    producedArtifacts: [artifact('art-1', 'output-1')]
  }).ok, true);
  assert.equal(handoff.validateHandoff({
    handoff: h, expected: { objectiveDigest: sha256('alternate task') },
    producedArtifacts: [artifact('art-1', 'output-1')]
  }).code, 'HANDOFF_OBJECTIVE_MISMATCH');
});

it('historical raw-objective handoffs are refused for replay even with a matching digest', () => {
  const { digest, ...body } = validHandoff();
  body.objective = 'implement a parser';
  const legacy = { ...body, digest: handoff.digestOf(body) };
  assert.equal(handoff.validateHandoff({
    handoff: legacy, producedArtifacts: [artifact('art-1', 'output-1')]
  }).code, 'HANDOFF_OBJECTIVE_BINDING_INVALID');
});
