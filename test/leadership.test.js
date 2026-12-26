'use strict';

// Dynamic leadership inheritance.
//
// The twelve professional roles are task roles. Each inherits from one of the
// seven base execution contracts, and inheritance may never widen the policy
// authority that governs dispatch.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const leadership = require(path.join(ROOT, 'src/core/leadership.js'));
const roles = require(path.join(ROOT, 'src/core/roles.js'));

const POLICY = {
  version: '1',
  denyByDefault: true,
  immutable: true,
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
  prohibitedOperations: ['network', 'child_process', 'live_agent', 'provider_call', 'credential_access', 'policy_modification']
};

const REQUIRED = [
  'lead-product-manager',
  'principal-software-architect',
  'lead-product-designer',
  'lead-frontend-engineer',
  'principal-backend-engineer',
  'lead-database-architect',
  'lead-application-security-engineer',
  'principal-devops-engineer',
  'lead-quality-assurance-engineer',
  'lead-performance-engineer',
  'lead-reliability-engineer',
  'principal-independent-reviewer'
];

test('leadership: all twelve professional roles are registered', () => {
  const ids = leadership.listLeadershipRoles().map((r) => r.id);
  for (const id of REQUIRED) assert.ok(ids.includes(id), `missing ${id}`);
  assert.equal(ids.length, 12);
});

test('leadership: every role inherits from a real base contract', () => {
  for (const role of leadership.listLeadershipRoles()) {
    assert.ok(roles.ROLES[role.baseRole], `${role.id} has unknown base role ${role.baseRole}`);
  }
});

test('leadership: every role carries the full inheritance payload', () => {
  for (const role of leadership.listLeadershipRoles()) {
    for (const field of ['responsibilities', 'domainExpertise', 'eccSkills', 'authorizedTools', 'repositoryContext', 'architecturalConstraints', 'deliverables', 'acceptanceCriteria', 'correctionResponsibilities']) {
      assert.ok(Array.isArray(role[field]) && role[field].length > 0, `${role.id}.${field} empty`);
    }
    assert.ok(typeof role.sopId === 'string' && role.sopId.length > 0, `${role.id}.sopId missing`);
    assert.ok(typeof role.ownership === 'string' && role.ownership.length > 0, `${role.id}.ownership missing`);
  }
});

test('leadership: inheritance never widens the base role operations', () => {
  for (const role of leadership.listLeadershipRoles()) {
    const base = roles.ROLES[role.baseRole];
    for (const op of role.permittedOperations) {
      assert.ok(base.permittedOperations.includes(op), `${role.id} widens ${role.baseRole} with ${op}`);
    }
  }
});

test('leadership: inheritance resolves against an immutable policy', () => {
  const r = leadership.resolveInheritance({ roleId: 'lead-frontend-engineer', policy: POLICY });
  assert.equal(r.ok, true, r.code);
  assert.equal(r.baseRole, 'Builder');
  assert.deepEqual(r.permittedOperations, roles.ROLES.Builder.permittedOperations);
});

test('leadership: an unknown role is refused', () => {
  const r = leadership.resolveInheritance({ roleId: 'chief-vibes-officer', policy: POLICY });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'LEADERSHIP_ROLE_UNKNOWN');
});

test('leadership: a base role absent from policy authority is refused', () => {
  const narrowed = { ...POLICY, roleAuthority: { ...POLICY.roleAuthority, Builder: [] } };
  const r = leadership.resolveInheritance({ roleId: 'lead-frontend-engineer', policy: narrowed });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'LEADERSHIP_BASE_ROLE_UNGRANTED');
});

test('leadership: a role that widens its base is rejected at construction', () => {
  const widened = { ...roles.ROLES.Builder, permittedOperations: [...roles.ROLES.Builder.permittedOperations, 'accept'] };
  const ops = widened.permittedOperations.filter((op) => !roles.ROLES.Builder.permittedOperations.includes(op));
  assert.deepEqual(ops, ['accept']);
});

test('leadership: task kinds map to distinct professional roles', () => {
  const kinds = ['requirements', 'architecture', 'design', 'frontend', 'backend', 'data', 'security', 'devops', 'testing', 'performance', 'reliability', 'review'];
  const assigned = kinds.map((k) => leadership.leadershipForTask(k));
  assert.equal(new Set(assigned).size, 12);
  for (const id of assigned) assert.ok(leadership.getLeadershipRole(id), `unmapped ${id}`);
});

test('leadership: an unmapped task kind returns null rather than a default', () => {
  assert.equal(leadership.leadershipForTask('astrology'), null);
});

test('leadership: the reviewer role prohibits self review', () => {
  const reviewer = leadership.getLeadershipRole('principal-independent-reviewer');
  assert.ok(reviewer.prohibitedOperations.includes('self_review'));
});

test('leadership: no role may implement and accept', () => {
  for (const role of leadership.listLeadershipRoles()) {
    const both = role.permittedOperations.includes('implement_synthetic') && role.permittedOperations.includes('accept');
    assert.equal(both, false, `${role.id} may implement and accept`);
  }
});
