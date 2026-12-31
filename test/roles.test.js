'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const roles = require('../src/core/roles');

const REQUIRED_ROLES = ['Conductor', 'Scout', 'Architect', 'Builder', 'Verifier', 'Reviewer', 'Security'];
const REQUIRED_FIELDS = [
  'responsibilities', 'authority', 'requiredInputs', 'expectedOutputs',
  'permittedOperations', 'prohibitedOperations', 'acceptanceCriteria',
  'handoffRequirements', 'resourceLimits', 'failureConditions', 'escalationConditions',
  'delegationDescription', 'modelTier', 'process', 'outputContract', 'example'
];

describe('role contracts', () => {
  it('defines exactly the seven initial logical roles', async () => {
    assert.deepEqual(Object.keys(roles.ROLES).sort(), [...REQUIRED_ROLES].sort());
  });

  it('every role defines all required contract fields', async () => {
    for (const id of REQUIRED_ROLES) {
      const r = roles.ROLES[id];
      assert.equal(r.id, id);
      for (const f of REQUIRED_FIELDS) {
        assert.ok(r[f] !== undefined, `${id} missing ${f}`);
      }
      for (const f of ['responsibilities', 'permittedOperations', 'acceptanceCriteria']) {
        assert.ok(Array.isArray(r[f]) && r[f].length > 0, `${id}.${f} must be a non-empty array`);
      }
      assert.ok(r.resourceLimits && typeof r.resourceLimits === 'object', `${id} missing resourceLimits`);
    }
  });

  it('contracts are immutable', async () => {
    assert.ok(Object.isFrozen(roles.ROLES));
    for (const id of REQUIRED_ROLES) {
      assert.ok(Object.isFrozen(roles.ROLES[id]), `${id} not frozen`);
      assert.ok(Object.isFrozen(roles.ROLES[id].process), `${id}.process not frozen`);
      assert.ok(Object.isFrozen(roles.ROLES[id].outputContract), `${id}.outputContract not frozen`);
    }
  });

  it('Reviewer holds rejection authority; Builder cannot accept', async () => {
    assert.ok(roles.ROLES.Reviewer.permittedOperations.includes('reject'));
    assert.ok(!roles.ROLES.Builder.permittedOperations.includes('accept'));
    assert.ok(!roles.ROLES.Builder.permittedOperations.includes('reject'));
    assert.ok(roles.canPerform('Reviewer', 'reject'));
    assert.equal(roles.canPerform('Builder', 'accept'), false);
  });

  it('Security owns policy evaluation; Conductor owns authorization', async () => {
    assert.ok(roles.ROLES.Security.permittedOperations.includes('evaluate_policy'));
    assert.ok(roles.ROLES.Conductor.permittedOperations.includes('authorize'));
  });

  it('no role permits platform-escape operations', async () => {
    const forbidden = ['network', 'child_process', 'live_agent', 'provider_call', 'credential_access'];
    for (const id of REQUIRED_ROLES) {
      for (const op of forbidden) {
        assert.ok(!roles.ROLES[id].permittedOperations.includes(op), `${id} permits ${op}`);
      }
    }
  });

  it('canPerform resolves authority from the contract', async () => {
    assert.equal(roles.canPerform('Verifier', 'verify'), true);
    assert.equal(roles.canPerform('Verifier', 'accept'), false);
    assert.equal(roles.canPerform('Nope', 'verify'), false);
  });

  it('adapter instructions require artifact-exercised verification and enumerated variant coverage (RapidFix extension-test regression)', async () => {
    const ins = roles.ROLE_INSTRUCTIONS;
    assert.match(ins.Verifier, /shipped artifact itself/);
    assert.match(ins.Verifier, /Never re-implement candidate logic/);
    assert.match(ins.Verifier, /mutation control/);
    assert.match(ins.Architect, /Enumerate every variant/);
    assert.match(ins.Architect, /zero\/null/);
    assert.match(ins.Architect, /mutation negative control/);
    assert.match(ins.Builder, /complete for every key any caller can pass/);
    assert.match(ins.Builder, /canonical machine values/);
    assert.match(ins.Builder, /dedicated live region/);
    assert.match(ins.Builder, /flag the assumption explicitly/);
    assert.match(ins.Architect, /Pin boundary semantics/);
    assert.match(ins.Architect, /threshold±1/);
    assert.match(ins.Architect, /window vs bookable count/);
    assert.match(ins.Verifier, /threshold±1/);
    assert.match(ins.Verifier, /every text style actually used/);
    assert.match(ins.Verifier, /Static substring presence is never behavior evidence/);
    assert.ok(roles.ROLES.Verifier.acceptanceCriteria.some((c) => /never re-implemented logic/.test(c)));
    assert.ok(roles.ROLES.Verifier.acceptanceCriteria.some((c) => /threshold±1/.test(c)));
    // Final-bytes binding + load probe + change traceability (RapidFix repair round).
    assert.match(ins.Verifier, /load probe/);
    assert.match(ins.Verifier, /zero console errors/);
    assert.match(ins.Verifier, /any edit after your walk voids it/);
    assert.match(ins.Verifier, /regression probes of paths that passed before/);
    assert.match(ins.Builder, /must map to a confirmed defect/);
    assert.match(ins.Builder, /scope violations/);
    assert.match(ins.Builder, /only the final bytes are verified/);
    assert.match(ins.Architect, /from the enumerated matrix/);
    assert.ok(roles.ROLES.Builder.acceptanceCriteria.some((c) => /no unmapped edits/.test(c)));
    assert.ok(roles.ROLES.Verifier.acceptanceCriteria.some((c) => /Load probe clean/.test(c)));
    assert.ok(roles.ROLES.Conductor.acceptanceCriteria.some((c) => /final candidate bytes/.test(c)));
    // Reporting integrity (RapidFix repair round 2): diff-derived maps,
    // reachable-path confirmation, no ACCEPT over unverified core paths.
    assert.match(ins.Builder, /normative source \(brief clause, spec pattern, measured threshold\)/);
    assert.match(ins.Builder, /unreachable code that merely looks incomplete/);
    assert.match(ins.Verifier, /baseline→final diff — every hunk mapped/);
    assert.match(ins.Verifier, /recompute every derived display value/);
    assert.match(ins.Reviewer, /never ACCEPT over an unexecuted core path/);
    assert.match(ins.Conductor, /never from subagent prose alone/);
    assert.ok(roles.ROLES.Builder.acceptanceCriteria.some((c) => /normative source/.test(c)));
    assert.ok(roles.ROLES.Verifier.acceptanceCriteria.some((c) => /every hunk mapped/.test(c)));
    assert.ok(roles.ROLES.Reviewer.acceptanceCriteria.some((c) => /No ACCEPT while any core reachable path is unverified/.test(c)));
    assert.ok(roles.ROLES.Conductor.acceptanceCriteria.some((c) => /gate-table ticks cite their evidence/.test(c)));
    // Rendered layout (RapidFix post-acceptance screenshots): DOM walks
    // cannot see headline breaks, dead space, or off-scale spacing.
    assert.match(ins.Verifier, /rendered screenshots of the hero and every section/);
    assert.match(ins.Verifier, /hyphen-split headline phrases/);
    assert.match(ins.Verifier, /single-word orphan lines/);
    assert.match(ins.Builder, /hyphen-split key phrase, single-word orphan line/);
    assert.match(ins.Architect, /headline break discipline at every target width/);
    assert.ok(roles.ROLES.Verifier.acceptanceCriteria.some((c) => /Rendered-layout evidence/.test(c)));
    assert.ok(roles.ROLES.Builder.acceptanceCriteria.some((c) => /Rendered layout as built/.test(c)));
    // Mechanical bundle gate (RapidFix rounds 2–4, third recurrence):
    // standalone-round evidence is checked by tooling, not prose.
    assert.match(ins.Verifier, /check-round-bundle\.js against the dispatch manifest/);
    assert.match(ins.Builder, /dispatch manifest starting hash/);
    assert.match(ins.Architect, /check-round-bundle\.js --init/);
    assert.ok(roles.ROLES.Verifier.acceptanceCriteria.some((c) => /mechanical gate/.test(c)));
  });
});
