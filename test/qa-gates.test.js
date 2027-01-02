'use strict';
// QA phase gates (SOP-01 §4b): G0 plan gate, G1 build-ready gate,
// G2 evidence gate (existing SOP-08 machinery), G3 review gate.
// Plan-time structural checks (validatePhaseGates) and dispatch-time
// phase-exit authorization (dispatchGateViolation) are pure planner
// functions; the runtime wires both fail-closed. These tests pin the
// gate semantics and the bounded-correction behavior end to end.
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const runtime = require('../src/core/runtime');
const roles = require('../src/core/roles');
const { createMockAdapter } = require('../src/adapters/mock-adapter');
const { basePolicy } = require('../src/harness/benchmark');

const DIR = path.join(__dirname, '..', 'evidence', 'qa-gates-test');
const IMPL_TEXT = 'implement a small parser function';
const IMPL_CLASSIFICATION = { category: 'implementation', riskLevel: 'low', verificationDepth: 'independent' };
const IMPL_CAP = [{ id: 'impl', permittedOperations: ['plan', 'implement_synthetic', 'verify', 'review'] }];

describe('QA phase gates - plan-time structural validation', () => {
  it('planSteps output passes for a direct question (depth-tiered exemption)', () => {
    const steps = runtime.planSteps({
      classification: { category: 'question', riskLevel: 'low', requiredRoles: ['Conductor'], verificationDepth: 'none' },
      capabilities: []
    });
    assert.deepEqual(runtime.validatePhaseGates(steps), []);
  });

  it('planSteps output passes for implementation', () => {
    const steps = runtime.planSteps({ classification: IMPL_CLASSIFICATION, capabilities: IMPL_CAP });
    assert.ok(steps.some((s) => s.role === 'Architect'));
    assert.ok(steps.some((s) => s.role === 'Builder'));
    assert.deepEqual(runtime.validatePhaseGates(steps), []);
  });

  it('planSteps output passes with task-set lanes (verifier depends on every lane)', () => {
    const steps = runtime.planSteps({
      classification: IMPL_CLASSIFICATION,
      capabilities: IMPL_CAP,
      lanes: [{ id: 'auth', scope: 'src/auth' }, { id: 'api', scope: 'src/api' }]
    });
    assert.deepEqual(runtime.validatePhaseGates(steps), []);
    const verifier = steps.find((s) => s.role === 'Verifier');
    assert.ok(verifier.dependsOn.includes('s1-auth') && verifier.dependsOn.includes('s1-api'));
  });

  it('G0: Builder without any Architect step is refused', () => {
    const issues = runtime.validatePhaseGates([{ id: 's1', role: 'Builder', dependsOn: [] }]);
    assert.ok(issues.some((i) => /phase gate G0: step s1 \(Builder\) has no Architect predecessor/.test(i)), JSON.stringify(issues));
  });

  it('G0: Builder not depending on the Architect step is refused', () => {
    const issues = runtime.validatePhaseGates([
      { id: 'ar1', role: 'Architect', dependsOn: [] },
      { id: 's1', role: 'Builder', dependsOn: [] }
    ]);
    assert.ok(issues.some((i) => /phase gate G0: step s1 \(Builder\) is missing dependency on Architect step ar1/.test(i)), JSON.stringify(issues));
  });

  it('G1: Verifier without any Builder step is refused', () => {
    const issues = runtime.validatePhaseGates([
      { id: 'ar1', role: 'Architect', dependsOn: [] },
      { id: 'v1', role: 'Verifier', dependsOn: ['ar1'] }
    ]);
    assert.ok(issues.some((i) => /phase gate G1: step v1 \(Verifier\) has no Builder predecessor/.test(i)), JSON.stringify(issues));
  });

  it('G1: Verifier depending on only one of two lanes is refused (integrated candidate)', () => {
    const issues = runtime.validatePhaseGates([
      { id: 'ar1', role: 'Architect', dependsOn: [] },
      { id: 's1-auth', role: 'Builder', dependsOn: ['ar1'] },
      { id: 's1-api', role: 'Builder', dependsOn: ['ar1'] },
      { id: 'v1', role: 'Verifier', dependsOn: ['s1-auth'] }
    ]);
    assert.ok(issues.some((i) => /phase gate G1: step v1 \(Verifier\) is missing dependency on Builder step s1-api/.test(i)), JSON.stringify(issues));
  });

  it('G3: Reviewer without any Builder step is refused', () => {
    const issues = runtime.validatePhaseGates([{ id: 'r1', role: 'Reviewer', dependsOn: [] }]);
    assert.ok(issues.some((i) => /phase gate G3: step r1 \(Reviewer\) has no Builder predecessor/.test(i)), JSON.stringify(issues));
  });

  it('research-light plan (Scout + Architect, no build) passes', () => {
    assert.deepEqual(runtime.validatePhaseGates([
      { id: 'sc1', role: 'Scout', dependsOn: [] },
      { id: 'ar1', role: 'Architect', dependsOn: ['sc1'] }
    ]), []);
  });
});

describe('QA phase gates - dispatch authorization', () => {
  it('G0: Builder is refused before any Architect exit, allowed after', () => {
    assert.match(runtime.dispatchGateViolation({ id: 's1', role: 'Builder' }, {}), /phase gate G0/);
    assert.equal(runtime.dispatchGateViolation({ id: 's1', role: 'Builder' }, { completedRoles: ['Architect'] }), null);
    assert.equal(runtime.dispatchGateViolation({ id: 's1', role: 'Builder' }, { completedRoles: new Set(['Architect']) }), null);
  });

  it('G1: Verifier requires a Builder phase exit', () => {
    assert.match(
      runtime.dispatchGateViolation({ id: 'v1', role: 'Verifier' }, { completedRoles: ['Architect'] }),
      /phase gate G1: .*no Builder phase exit/
    );
    assert.equal(
      runtime.dispatchGateViolation({ id: 'v1', role: 'Verifier' }, { completedRoles: ['Builder'], builderArtifacts: 2 }),
      null
    );
  });

  it('G1 artifact ownership: zero-artifact refusal only where G2 cannot judge (requireArtifacts)', () => {
    // With evidence contracts governing the run, G2 owns completeness and
    // the dispatch gate must not preempt EVIDENCE_CONTRACT_FAILED repair.
    assert.equal(
      runtime.dispatchGateViolation({ id: 'v1', role: 'Verifier' }, { completedRoles: ['Builder'], builderArtifacts: 0 }),
      null
    );
    // Capability fallback (no contracts): G1 owns the candidate minimum.
    assert.match(
      runtime.dispatchGateViolation({ id: 'v1', role: 'Verifier' }, { completedRoles: ['Builder'], builderArtifacts: 0, requireArtifacts: true }),
      /phase gate G1: .*zero candidate-bound artifacts/
    );
    assert.equal(
      runtime.dispatchGateViolation({ id: 'v1', role: 'Verifier' }, { completedRoles: ['Builder'], builderArtifacts: 1, requireArtifacts: true }),
      null
    );
  });

  it('G3: Reviewer is refused before any Builder exit', () => {
    assert.match(runtime.dispatchGateViolation({ id: 'r1', role: 'Reviewer' }, { completedRoles: new Set() }), /phase gate G3/);
    assert.equal(runtime.dispatchGateViolation({ id: 'r1', role: 'Reviewer' }, { completedRoles: ['Builder'] }), null);
  });

  it('ungated roles (Conductor, Architect, Scout) are never refused', () => {
    for (const role of ['Conductor', 'Architect', 'Scout']) {
      assert.equal(runtime.dispatchGateViolation({ id: 'x1', role }, {}), null);
    }
  });
});

describe('QA phase gates - role contracts', () => {
  it('every gated role carries a phase-exit acceptance criterion', () => {
    const has = (role, re) => roles.ROLES[role].acceptanceCriteria.some((c) => re.test(c));
    assert.ok(has('Architect', /Phase exit G0/));
    assert.ok(has('Builder', /Phase exit G1/));
    assert.ok(has('Verifier', /Phase exit G2/));
    assert.ok(has('Reviewer', /Phase exit G3/));
    assert.ok(has('Conductor', /phase gate/));
  });

  it('Kilo-facing role instructions name their phase gate', () => {
    assert.match(roles.ROLE_INSTRUCTIONS.Architect, /G0 QA phase gate/);
    assert.match(roles.ROLE_INSTRUCTIONS.Builder, /G1 QA phase gate/);
    assert.match(roles.ROLE_INSTRUCTIONS.Verifier, /G2 evidence gate/);
    assert.match(roles.ROLE_INSTRUCTIONS.Reviewer, /G3 QA phase gate/);
    assert.match(roles.ROLE_INSTRUCTIONS.Conductor, /QA phase gates at dispatch authorization/);
  });
});

let seq = 0;
// Mock adapter whose Builder exits with zero artifacts for the first
// `emptyTimes` Builder executions, then behaves (the G1 violation).
function flakyBuilderAdapter(emptyTimes) {
  const base = createMockAdapter({});
  let builderCalls = 0;
  return {
    execute: async (req) => {
      const r = await base.execute(req);
      if (req.identity.roleId === 'Builder') {
        builderCalls += 1;
        if (builderCalls <= emptyTimes) return { ...r, artifacts: [], claims: [] };
      }
      return r;
    }
  };
}

describe('QA phase gates - runtime integration', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  async function run(adapterFactory, budgets = {}, text = IMPL_TEXT) {
    return runtime.runWorkflow({
      runId: `qa-gates-${++seq}`,
      text,
      policy: basePolicy(),
      ledgerDir: DIR,
      adapterFactory,
      budgets
    });
  }

  it('happy path is unaffected: a complete run is still accepted', async () => {
    const r = await run(() => createMockAdapter({}));
    assert.equal(r.outcome, 'accepted', JSON.stringify(r.reasons));
    assert.ok(!r.diagnoses.some((d) => d.code === 'QA_GATE_FAILED'));
  });

  // 'refactor the widget module' classifies as implementation but matches
  // no capability (capability fallback): no evidence contracts govern the
  // run, so G1 owns the candidate-existence minimum (SOP-01 §4b). With a
  // contract selected, zero-artifact completeness is G2's job instead —
  // pinned by the ORC-008 / bounded-evidence-repair suites.
  const FALLBACK_TEXT = 'refactor the widget module';

  it('G1: zero-artifact Builder exit refuses Verifier dispatch where no evidence contract governs', async () => {
    const r = await run(() => flakyBuilderAdapter(Number.POSITIVE_INFINITY), { maxCorrections: 0 }, FALLBACK_TEXT);
    assert.equal(r.outcome, 'rejected', JSON.stringify(r.reasons));
    const gate = r.diagnoses.find((d) => d.code === 'QA_GATE_FAILED');
    assert.ok(gate, 'QA_GATE_FAILED diagnosis recorded');
    assert.equal(gate.role, 'Verifier');
    assert.equal(gate.retryable, false, 'no correction budget remains');
    assert.ok(r.reasons.some((x) => /phase gate G1: .*zero candidate-bound artifacts/.test(x)), JSON.stringify(r.reasons));
  });

  it('gate failure drives bounded correction, then accepts when the Builder complies', async () => {
    const r = await run(() => flakyBuilderAdapter(1), { maxCorrections: 2 }, FALLBACK_TEXT);
    assert.equal(r.outcome, 'accepted', JSON.stringify(r.reasons));
    assert.ok(r.metrics.correctionAttempts >= 1, 'correction loop engaged');
    const gate = r.diagnoses.find((d) => d.code === 'QA_GATE_FAILED');
    assert.ok(gate && gate.role === 'Verifier' && gate.retryable === true, 'first refusal was retryable within budget');
  });
});

describe('planning skill evaluation binding (SOP-06 §6)', () => {
  // capA outranks capB on relevance but requires Verifier, not Builder;
  // both authorize implement. Best-fit carrier preference must bind
  // capA to the Verifier step and capB to Builder — the old first-fit
  // bound capA to Builder (first authorizing step in plan order).
  const CAP_A = { id: 'cap-a', permittedOperations: ['implement_synthetic', 'verify'], requiredRoles: ['Verifier'], relevance: 9 };
  const CAP_B = { id: 'cap-b', permittedOperations: ['implement_synthetic'], requiredRoles: ['Builder'], relevance: 1 };

  it('binds each skill to its best-fit carrier step and records the evaluation', () => {
    const steps = runtime.planSteps({ classification: IMPL_CLASSIFICATION, capabilities: [CAP_A, CAP_B], text: IMPL_TEXT });
    const builder = steps.find((s) => s.role === 'Builder');
    const verifier = steps.find((s) => s.role === 'Verifier');
    assert.equal(builder.capabilityId, 'cap-b');
    assert.equal(verifier.capabilityId, 'cap-a');
    assert.equal(builder.skillEvaluation.selected, 'cap-b');
    const bCands = Object.fromEntries(builder.skillEvaluation.candidates.map((c) => [c.id, c]));
    assert.equal(bCands['cap-b'].disposition, 'selected');
    assert.equal(bCands['cap-b'].roleFit, true);
    assert.equal(bCands['cap-a'].disposition, 'bound-elsewhere');
    assert.match(bCands['cap-a'].reason, /bound to step v1/);
    assert.equal(verifier.skillEvaluation.selected, 'cap-a');
    assert.deepEqual(runtime.validateSkillEvaluation(steps), []);
  });

  it('steps with no authorizing skill carry no evaluation record', () => {
    const steps = runtime.planSteps({ classification: IMPL_CLASSIFICATION, capabilities: [], text: IMPL_TEXT });
    for (const s of steps) assert.equal(s.skillEvaluation, undefined, s.id);
    assert.deepEqual(runtime.validateSkillEvaluation(steps), []);
  });

  it('validateSkillEvaluation flags binding without evaluation and mismatched selection', () => {
    assert.ok(runtime.validateSkillEvaluation([{ id: 's1', role: 'Builder', capabilityId: 'cap-b' }])
      .some((i) => /without a planning skill evaluation/.test(i)));
    assert.ok(runtime.validateSkillEvaluation([{
      id: 's1', role: 'Builder', capabilityId: 'cap-b',
      skillEvaluation: { selected: 'cap-a', candidates: [{ id: 'cap-b', disposition: 'selected' }] }
    }]).some((i) => /evaluation selects cap-a but binds cap-b/.test(i)));
    assert.ok(runtime.validateSkillEvaluation([{
      id: 's1', role: 'Builder', capabilityId: 'cap-b',
      skillEvaluation: { selected: 'cap-b', candidates: [{ id: 'cap-b', disposition: 'unbound' }] }
    }]).some((i) => /disposition is unbound, not selected/.test(i)));
  });
});
