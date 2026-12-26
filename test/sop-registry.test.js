'use strict';

// Versioned SOP registry and enforcement.
//
// Every SOP declares the fourteen mandatory fields. Enforcement is against
// evidence the step actually produced, so a missing prerequisite, a skipped
// stage, a missing artifact or a skipped verification blocks acceptance.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const sops = require(path.join(ROOT, 'src/core/sop-registry.js'));
const leadership = require(path.join(ROOT, 'src/core/leadership.js'));

function fullEvidence(sop) {
  return {
    inputs: [...sop.requiredInputs],
    prerequisiteChecks: [...sop.prerequisiteChecks],
    stages: [...sop.executionStages],
    artifacts: [...sop.requiredArtifacts],
    verifications: [...sop.verificationMechanisms],
    skills: [...sop.mandatorySkills]
  };
}

test('sop: the registry is versioned', () => {
  assert.match(sops.VERSION, /^\d+\.\d+\.\d+$/);
});

test('sop: every SOP declares all fourteen mandatory fields', () => {
  assert.equal(sops.MANDATORY_FIELDS.length, 15);
  for (const sop of sops.listSops()) {
    for (const field of sops.MANDATORY_FIELDS) {
      assert.ok(sop[field] !== undefined && sop[field] !== null, `${sop.id} missing ${field}`);
    }
  }
});

test('sop: every leadership role has a registered SOP', () => {
  for (const role of leadership.listLeadershipRoles()) {
    const sop = sops.getSop(role.sopId);
    assert.ok(sop, `${role.id} references missing ${role.sopId}`);
    assert.equal(sop.role, role.id);
  }
});

test('sop: every SOP validates', () => {
  for (const sop of sops.listSops()) {
    const v = sops.validateSop(sop);
    assert.equal(v.ok, true, `${sop.id}: ${v.code} ${v.detail || ''}`);
  }
});

test('sop: an incomplete SOP is refused', () => {
  const v = sops.validateSop({ id: 'SOP-X', role: 'lead-product-manager' });
  assert.equal(v.ok, false);
  assert.equal(v.code, 'SOP_INCOMPLETE');
});

test('sop: an empty mandatory field is refused', () => {
  const base = { ...sops.getSop('SOP-QA-001'), executionStages: [] };
  const v = sops.validateSop(base);
  assert.equal(v.ok, false);
  assert.equal(v.code, 'SOP_FIELD_EMPTY');
  assert.equal(v.detail, 'executionStages');
});

test('sop: complete evidence satisfies the SOP', () => {
  const sop = sops.getSop('SOP-QA-001');
  const r = sops.enforceSop({ sop, evidence: fullEvidence(sop) });
  assert.equal(r.ok, true, `${r.code} ${r.detail || ''}`);
  assert.equal(r.code, 'SOP_SATISFIED');
});

test('sop: a missing prerequisite input blocks acceptance', () => {
  const sop = sops.getSop('SOP-QA-001');
  const ev = fullEvidence(sop);
  ev.inputs = [];
  const r = sops.enforceSop({ sop, evidence: ev });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'SOP_PREREQUISITE_MISSING');
  assert.equal(r.classification, 'PREREQUISITE_MISSING');
});

test('sop: a failed prerequisite check blocks acceptance', () => {
  const sop = sops.getSop('SOP-SEC-001');
  const ev = fullEvidence(sop);
  ev.prerequisiteChecks = [];
  const r = sops.enforceSop({ sop, evidence: ev });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'SOP_PREREQUISITE_MISSING');
});

test('sop: a skipped mandatory stage blocks acceptance', () => {
  const sop = sops.getSop('SOP-DESIGN-001');
  const ev = fullEvidence(sop);
  ev.stages = ev.stages.filter((s) => s !== 'render');
  const r = sops.enforceSop({ sop, evidence: ev });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'SOP_STAGE_SKIPPED');
  assert.equal(r.detail, 'render');
});

test('sop: a missing required artifact blocks acceptance', () => {
  const sop = sops.getSop('SOP-DESIGN-001');
  const ev = fullEvidence(sop);
  ev.artifacts = [];
  const r = sops.enforceSop({ sop, evidence: ev });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'SOP_ARTIFACT_MISSING');
});

test('sop: a skipped verification blocks acceptance', () => {
  const sop = sops.getSop('SOP-QA-001');
  const ev = fullEvidence(sop);
  ev.verifications = [];
  const r = sops.enforceSop({ sop, evidence: ev });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'SOP_VERIFICATION_SKIPPED');
});

test('sop: an inactive mandatory skill blocks acceptance', () => {
  const sop = sops.getSop('SOP-SEC-001');
  const ev = fullEvidence(sop);
  ev.skills = [];
  const r = sops.enforceSop({ sop, evidence: ev });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'SOP_SKILL_INACTIVE');
});

test('sop: an incomplete SOP is refused before any evidence is read', () => {
  const r = sops.enforceSop({ sop: { id: 'SOP-X' }, evidence: {} });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'SOP_INCOMPLETE');
});

test('sop: selection by role returns that role SOP', () => {
  const selected = sops.selectSops({ roleId: 'lead-database-architect' });
  assert.deepEqual(selected.map((s) => s.id), ['SOP-DATA-001']);
});

test('sop: design SOP requires rendered evaluation and accessibility', () => {
  const sop = sops.getSop('SOP-DESIGN-001');
  assert.ok(sop.verificationMechanisms.includes('browser-render'));
  assert.ok(sop.qualityRequirements.some((q) => q.includes('contrast')));
  assert.ok(sop.qualityRequirements.some((q) => q.includes('accessibility')));
  assert.ok(sop.qualityRequirements.some((q) => q.includes('responsive')));
});

test('sop: security SOP requires an attempted adversarial control', () => {
  const sop = sops.getSop('SOP-SEC-001');
  assert.ok(sop.verificationMechanisms.includes('adversarial-negative-control'));
  assert.ok(sop.acceptanceCriteria.some((c) => c.includes('adversarial')));
});

test('sop: review SOP requires a reviewer identity distinct from the producer', () => {
  const sop = sops.getSop('SOP-REVIEW-001');
  assert.ok(sop.prerequisiteChecks.some((c) => c.includes('differs from producer')));
});
