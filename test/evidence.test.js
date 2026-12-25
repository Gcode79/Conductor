'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const evidence = require('../src/core/evidence');

// The identity check is mandatory: fixture artifacts are produced by this identity.
const validate = (args) => evidence.validateEvidence({ trustedIdentities: ['builder-identity-1'], ...args });

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

function artifactFixture(overrides = {}) {
  const content = overrides.content ?? 'candidate-output-v1';
  return {
    id: overrides.id ?? 'art-1',
    claimType: overrides.claimType ?? 'artifact_produced',
    claimKey: overrides.claimKey ?? 'parser-output',
    content,
    contentHash: overrides.contentHash ?? sha(content),
    producedByIdentityHash: overrides.producedByIdentityHash ?? 'builder-identity-1',
    candidateHash: overrides.candidateHash ?? 'candidate-A',
    ...overrides
  };
}

const BASE_CONTRACT = {
  requiredClaims: [
    { claimType: 'artifact_produced', minEvidence: 1 },
    { claimType: 'test_executed', minEvidence: 1 }
  ]
};

describe('evidence validation engine', () => {
  it('accepts a complete, fresh, candidate-bound evidence set', async () => {
    const r = validate({
      candidateHash: 'candidate-A',
      contract: BASE_CONTRACT,
      claims: [
        { id: 'c1', claimType: 'artifact_produced', claimKey: 'parser-output', evidenceIds: ['art-1'] },
        { id: 'c2', claimType: 'test_executed', claimKey: 'parser-test', evidenceIds: ['art-2'] }
      ],
      artifacts: [
        artifactFixture(),
        artifactFixture({ id: 'art-2', claimType: 'test_executed', claimKey: 'parser-test', content: 'test-pass-output' })
      ]
    });
    assert.equal(r.accepted, true);
    assert.deepEqual(r.reasons, []);
  });

  it('rejects a completion claim with no evidence (unsupported claim)', async () => {
    const r = validate({
      candidateHash: 'candidate-A',
      contract: BASE_CONTRACT,
      claims: [{ id: 'c1', claimType: 'artifact_produced', claimKey: 'parser-output', evidenceIds: [] }],
      artifacts: []
    });
    assert.equal(r.accepted, false);
    assert.ok(r.reasons.some((x) => /missing evidence/i.test(x.reason)), JSON.stringify(r.reasons));
  });

  it('rejects evidence whose content hash does not match its content (invalid evidence)', async () => {
    const r = validate({
      candidateHash: 'candidate-A',
      contract: BASE_CONTRACT,
      claims: [{ id: 'c1', claimType: 'artifact_produced', claimKey: 'parser-output', evidenceIds: ['art-1'] }],
      artifacts: [artifactFixture({ contentHash: sha('something-else') })]
    });
    assert.equal(r.accepted, false);
    assert.ok(r.reasons.some((x) => /hash mismatch/i.test(x.reason)));
  });

  it('rejects evidence bound to a different candidate (ORC-003)', async () => {
    const r = validate({
      candidateHash: 'candidate-B',
      contract: BASE_CONTRACT,
      claims: [{ id: 'c1', claimType: 'artifact_produced', claimKey: 'parser-output', evidenceIds: ['art-1'] }],
      artifacts: [artifactFixture({ candidateHash: 'candidate-A' })]
    });
    assert.equal(r.accepted, false);
    assert.ok(r.reasons.some((x) => /candidate/i.test(x.reason)));
  });

  it('a successful exit code alone never satisfies a claim (ORC-002)', async () => {
    const r = validate({
      candidateHash: 'candidate-A',
      contract: BASE_CONTRACT,
      claims: [{ id: 'c1', claimType: 'test_executed', claimKey: 'parser-test', evidenceIds: ['art-x'], exitCode: 0 }],
      artifacts: [artifactFixture({ id: 'art-x', claimType: 'test_executed', claimKey: 'parser-test', content: '', kind: 'exit-code' })]
    });
    assert.equal(r.accepted, false);
    assert.ok(r.reasons.length > 0);
  });

  it('detects contradictory artifacts for the same claim key (ORC-007)', async () => {
    const r = validate({
      candidateHash: 'candidate-A',
      contract: BASE_CONTRACT,
      claims: [
        { id: 'c1', claimType: 'artifact_produced', claimKey: 'parser-output', evidenceIds: ['art-1', 'art-2'] },
        { id: 'c2', claimType: 'test_executed', claimKey: 'parser-test', evidenceIds: ['art-3'] }
      ],
      artifacts: [
        artifactFixture({ id: 'art-1', content: 'output-v1' }),
        artifactFixture({ id: 'art-2', content: 'output-v2-conflicting' }),
        artifactFixture({ id: 'art-3', claimType: 'test_executed', claimKey: 'parser-test', content: 'ok' })
      ]
    });
    assert.equal(r.accepted, false);
    assert.ok(r.reasons.some((x) => /contradict/i.test(x.reason)));
  });

  it('ignores irrelevant artifacts (wrong claim key) - they do not count as evidence', async () => {
    const r = validate({
      candidateHash: 'candidate-A',
      contract: BASE_CONTRACT,
      claims: [{ id: 'c1', claimType: 'artifact_produced', claimKey: 'parser-output', evidenceIds: ['art-9'] }],
      artifacts: [artifactFixture({ id: 'art-9', claimKey: 'unrelated-thing' })]
    });
    assert.equal(r.accepted, false);
    assert.ok(r.reasons.some((x) => /irrelevant/i.test(x.reason)));
  });

  it('independent acceptance: producer cannot approve its own deliverable (ORC-005)', async () => {
    const r = evidence.reviewDisposition({
      producerIdentityHash: 'builder-identity-1',
      reviewerIdentityHash: 'builder-identity-1',
      reviewerRole: 'Builder',
      verdict: 'accept'
    });
    assert.equal(r.accepted, false);
    assert.match(r.reason, /self|independent/i);
    const ok = evidence.reviewDisposition({
      producerIdentityHash: 'builder-identity-1',
      reviewerIdentityHash: 'reviewer-identity-9',
      reviewerRole: 'Reviewer',
      verdict: 'accept'
    });
    assert.equal(ok.accepted, true);
  });
});
