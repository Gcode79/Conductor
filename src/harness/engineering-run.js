'use strict';

// Integrated engineering run (Phase 5).
//
// One execution path that connects the existing runtime, the engineering
// lifecycle, the design and backend quality gates and the acceptance contract.
// Transitions are driven by actual gate results: a failing gate routes into
// remediation and never reaches delivery, and a caller-supplied verdict can
// never override a failing gate.
//
// Synchronous: no network, no model call. The only I/O is reading the artifact
// snapshot that observation records are bound to, because a snapshot digest the
// caller supplies would prove nothing. The caller owns persistence through
// serializeRun/deserializeRun.

const lifecycle = require('./engineering-lifecycle');
const designQuality = require('./design-quality');
const backendQuality = require('./backend-quality');
const acceptance = require('./acceptance-contract');
const provenance = require('./observation-provenance');
const modelCapability = require('./model-capability');

const PHASES = lifecycle.PHASES;

function fail(code, detail, extra) {
  return { ok: false, code, detail: detail || null, ...(extra || {}) };
}

// Advance the lifecycle one phase at a time so history records every transition
// rather than a single jump.
function advanceTo(state, target) {
  let s = state;
  const targetIndex = PHASES.indexOf(target);
  while (PHASES.indexOf(s.phase) < targetIndex) {
    const next = PHASES[PHASES.indexOf(s.phase) + 1];
    const r = lifecycle.advance(s, { to: next });
    if (!r.ok) return { ok: false, code: r.code, state: r.state };
    s = r.state;
  }
  return { ok: true, code: 'ADVANCED', state: s };
}

function runEngineering(input = {}) {
  const {
    runId,
    text,
    requirements,
    designManifest,
    backendManifest,
    contractBinding,
    requirementEvidence = {},
    producerIdentityHash,
    observations,
    snapshot,
    review,
    nowMs = Date.now(),
    maxCorrections
  } = input;

  const created = lifecycle.createLifecycle({ taskId: runId, intent: text, requirements });
  if (!created.ok) return fail(created.code, created.detail, { lifecycle: null });
  let state = created.state;

  // Model capability is resolved before any work is planned. An insufficient
  // model is a genuine blocker, never a silent downgrade or a paid fallback.
  let strategy = null;
  if (input.model) {
    const selected = modelCapability.selectStrategy({ model: input.model, task: input.task || {} });
    if (!selected.ok) {
      return fail(selected.code, selected.detail, { lifecycle: state, strategy: null, blockers: [] });
    }
    strategy = selected.strategy;
  }

  const contract = acceptance.createContract({ taskId: runId, requirements });
  if (!contract.ok) return fail(contract.code, contract.detail, { lifecycle: state });

  // Requirements are recorded first: a claim without evidence is refused here,
  // before any gate runs.
  for (const id of requirements) {
    const evidenceIds = requirementEvidence[id];
    if (evidenceIds === undefined) continue;
    const r = lifecycle.recordRequirement(state, { id, status: 'SATISFIED', evidenceIds });
    if (!r.ok) return fail('ENGINEERING_CLAIM_UNSUPPORTED', r.detail, { lifecycle: r.state, requirementId: id });
    state = r.state;
  }

  // Frontend/backend contract binding is validated before functional testing, so
  // a disconnected control is caught as a design defect rather than by a user.
  const binding = lifecycle.validateContractBinding(state, contractBinding || {});
  if (!binding.ok) {
    return fail('ENGINEERING_CONTRACT_MISMATCH', null, {
      lifecycle: binding.state,
      unmatched: binding.unmatched
    });
  }
  state = binding.state;

  const design = designQuality.evaluate(designManifest || {});
  const backend = backendQuality.evaluate(backendManifest || {});

  const gateFailures = [...design.failures, ...backend.failures];

  // A failing gate routes into remediation with bounded corrections, then
  // escalates. It never reaches delivery.
  if (gateFailures.length > 0) {
    const budget = Number.isInteger(maxCorrections) && maxCorrections >= 0
      ? Math.min(maxCorrections, lifecycle.MAX_CORRECTIONS)
      : strategy
        ? Math.min(strategy.maxCorrections, lifecycle.MAX_CORRECTIONS)
        : lifecycle.MAX_CORRECTIONS;
    let s = state;
    const advanced = advanceTo(s, 'remediation');
    if (!advanced.ok) return fail(advanced.code, null, { lifecycle: advanced.state, blockers: gateFailures });
    s = advanced.state;
    for (let i = 0; i < budget; i += 1) {
      const c = lifecycle.beginCorrection(s, { reason: gateFailures[0].id });
      s = c.state;
      if (!c.ok) break;
    }
    // The corrective budget is spent and the defect is still present: escalate
    // rather than loop or silently deliver.
    if (s.blockers.length === 0) {
      const escalated = lifecycle.recordError(s, { phase: 'remediation', code: 'REMEDIATION_BUDGET_EXHAUSTED', ordinary: false });
      s = escalated.state;
    }
    return fail('ENGINEERING_REMEDIATION_REQUIRED', null, {
      lifecycle: s,
      design,
      backend,
      blockers: gateFailures
    });
  }

  const advanced = advanceTo(state, 'delivery');
  if (!advanced.ok) return fail(advanced.code, null, { lifecycle: advanced.state, design, backend });
  state = advanced.state;

  const completion = lifecycle.canClaimCompletion(state);
  if (!completion.ok) {
    return fail('ENGINEERING_REQUIREMENTS_INCOMPLETE', null, {
      lifecycle: state,
      design,
      backend,
      openRequirements: completion.openRequirements || [],
      missingPhases: completion.missingPhases || []
    });
  }

  // The acceptance score is computed from counted gate observations, never from
  // a caller-supplied number. A dimension whose observation was not produced by
  // an independently executed mechanism is unverified and earns no credit.
  const rawDimensions = {
    visual: { criteriaMet: design.checksPassed, criteriaTotal: design.checksTotal },
    frontend: { criteriaMet: design.checksPassed, criteriaTotal: design.checksTotal },
    backend: { criteriaMet: backend.checksPassed, criteriaTotal: backend.checksTotal },
    functional: { criteriaMet: requirements.length, criteriaTotal: requirements.length },
    architecture: { criteriaMet: backend.checksPassed, criteriaTotal: backend.checksTotal },
    security: { criteriaMet: backend.checksPassed, criteriaTotal: backend.checksTotal },
    performance: { criteriaMet: backend.checksPassed, criteriaTotal: backend.checksTotal },
    testing: { criteriaMet: backend.checksPassed, criteriaTotal: backend.checksTotal },
    accessibility: { criteriaMet: design.checksPassed, criteriaTotal: design.checksTotal }
  };
  // The snapshot is the artifact the observations must be bound to. Its digest is
  // recomputed here from the bytes on disk: a caller-supplied digest is a claim,
  // and an application that was never built has no snapshot to observe.
  const snapshotRoot = snapshot && typeof snapshot === 'object' ? snapshot.root : snapshot;
  const digested = provenance.snapshotDigest(snapshotRoot);
  if (!digested.ok) {
    return fail(digested.code, digested.detail, { lifecycle: state, design, backend, strategy });
  }

  const gated = provenance.gateDimensions(rawDimensions, observations, {
    runId,
    snapshotSha256: digested.sha256,
    nowMs
  });
  const base = {
    lifecycle: state,
    design,
    backend,
    acceptance: null,
    unverified: gated.unverified,
    strategy,
    snapshotSha256: digested.sha256,
    snapshotFiles: digested.files,
    observationDigests: gated.verified
  };

  if (gated.unverified.length > 0) {
    return fail('ENGINEERING_OBSERVATIONS_UNVERIFIED', gated.unverified.join(','), base);
  }

  // Independence is attested, not declared: the reviewer identity is bound to the
  // same run and snapshot, and the producer may never attest its own work.
  const reviewed = provenance.verifyReviewAttestation(review, {
    runId,
    snapshotSha256: digested.sha256,
    producerIdentityHash,
    nowMs
  });
  if (!reviewed.ok) {
    return fail('ENGINEERING_REVIEW_UNVERIFIED', reviewed.code, base);
  }

  const scored = acceptance.score(gated.dimensions, {
    producerIdentityHash,
    reviewerIdentityHash: reviewed.reviewerIdentityHash,
    reviewerRole: 'Reviewer'
  });

  const scoredBase = { ...base, acceptance: scored, reviewerDigest: reviewed.digest };

  if (scored.code === 'ACCEPTANCE_SELF_REVIEW') {
    return fail('ENGINEERING_SELF_REVIEW', null, scoredBase);
  }
  if (!scored.accepted) {
    return fail('ENGINEERING_ACCEPTANCE_REJECTED', scored.code, scoredBase);
  }
  return { ok: true, code: 'ENGINEERING_ACCEPTED', detail: null, ...scoredBase };}

function serializeRun(result) {
  return JSON.stringify({
    ok: result.ok,
    code: result.code,
    lifecycle: result.lifecycle,
    acceptance: result.acceptance ? { accepted: result.acceptance.accepted, score: result.acceptance.score, code: result.acceptance.code } : null
  }, null, 2);
}

function deserializeRun(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, code: 'ENGINEERING_RUN_INVALID', detail: 'not valid JSON' };
  }
  const restored = lifecycle.deserialize(JSON.stringify(parsed && parsed.lifecycle));
  if (!restored.ok) return { ok: false, code: 'ENGINEERING_RUN_INVALID', detail: restored.detail };
  return { ok: true, code: 'ENGINEERING_RUN_RESTORED', state: { ...parsed, lifecycle: restored.state } };
}

module.exports = { PHASES, runEngineering, serializeRun, deserializeRun };
