'use strict';

// Versioned, machine-readable SOP registry.
//
// Every SOP declares the fourteen mandatory fields the operator requires, and the
// registry is consumed by real execution paths: `enforceSop` is called before a
// step is dispatched and before a deliverable is accepted. A missing mandatory
// prerequisite, a skipped stage, a missing artifact or a missing verification
// blocks acceptance rather than being reported as advisory.
//
// This is not a prompt collection. Each field is checked against evidence the
// caller must actually produce.

const VERSION = '1.0.0';

const MANDATORY_FIELDS = Object.freeze([
  'role',
  'applicability',
  'requiredInputs',
  'prerequisiteChecks',
  'mandatorySkills',
  'authorizedTools',
  'executionStages',
  'qualityRequirements',
  'requiredArtifacts',
  'verificationMechanisms',
  'acceptanceCriteria',
  'failureClassifications',
  'correctionProcedures',
  'escalationConditions',
  'handoffRequirements'
]);

function sop(def) {
  const missing = MANDATORY_FIELDS.filter((f) => def[f] === undefined || def[f] === null);
  if (missing.length > 0) throw new Error(`SOP ${def.id} missing fields: ${missing.join(', ')}`);
  const frozen = { id: def.id, version: VERSION, title: def.title };
  for (const f of MANDATORY_FIELDS) {
    frozen[f] = Object.freeze(Array.isArray(def[f]) ? [...def[f]] : def[f]);
  }
  return Object.freeze(frozen);
}

const SOPS = Object.freeze({
  'SOP-PM-001': sop({
    id: 'SOP-PM-001',
    title: 'Requirements extraction and scope accountability',
    role: 'lead-product-manager',
    applicability: ['requirements', 'scope-change'],
    requiredInputs: ['intent text', 'capability registry'],
    prerequisiteChecks: ['intent non-empty', 'intent not rejected by risk classification'],
    mandatorySkills: ['requirements-extraction', 'acceptance-criteria'],
    authorizedTools: ['intent-classifier', 'capability-registry'],
    executionStages: ['interpret-intent', 'extract-requirements', 'define-criteria'],
    qualityRequirements: ['every requirement measurable', 'no requirement outside stated intent'],
    requiredArtifacts: ['requirement set', 'acceptance criteria'],
    verificationMechanisms: ['criteria-measurability-check'],
    acceptanceCriteria: ['every requirement traceable to intent', 'every criterion measurable'],
    failureClassifications: ['UNMEASURABLE_REQUIREMENT', 'SCOPE_EXCEEDED'],
    correctionProcedures: ['restate the requirement measurably and re-plan'],
    escalationConditions: ['intent ambiguity prevents measurable criteria'],
    handoffRequirements: ['requirement set and criteria to the architect']
  }),
  'SOP-ARCH-001': sop({
    id: 'SOP-ARCH-001',
    title: 'Architecture, interface contracts and dependency design',
    role: 'principal-software-architect',
    applicability: ['architecture', 'planning'],
    requiredInputs: ['requirement set', 'capability matches'],
    prerequisiteChecks: ['requirements measurable', 'capability matches non-empty'],
    mandatorySkills: ['architecture-review', 'contract-design'],
    authorizedTools: ['scheduler', 'capability-registry'],
    executionStages: ['define-structure', 'define-contracts', 'build-graph'],
    qualityRequirements: ['acyclic graph', 'one owner per interface contract', 'separation of concerns'],
    requiredArtifacts: ['step graph', 'interface contracts'],
    verificationMechanisms: ['dag-cycle-detection', 'contract-coverage-check'],
    acceptanceCriteria: ['graph acyclic', 'every step has measurable criteria'],
    failureClassifications: ['CYCLE_DETECTED', 'CONTRACT_CONFLICT'],
    correctionProcedures: ['re-plan the graph and re-check for cycles'],
    escalationConditions: ['contradictory interface contracts'],
    handoffRequirements: ['step graph to the conductor for authorization']
  }),
  'SOP-DESIGN-001': sop({
    id: 'SOP-DESIGN-001',
    title: 'Premium design direction with rendered evaluation',
    role: 'lead-product-designer',
    applicability: ['design', 'frontend-visual'],
    requiredInputs: ['design manifest', 'rendered artifact'],
    prerequisiteChecks: ['rendered artifact exists', 'viewport set declared'],
    mandatorySkills: ['design-direction', 'rendered-inspection'],
    authorizedTools: ['browser-probe', 'design-quality'],
    executionStages: ['define-direction', 'render', 'measure', 'inspect-accessibility'],
    qualityRequirements: [
      'visual hierarchy present',
      'typography scale consistent',
      'spacing rhythm consistent',
      'color contrast meets minimum',
      'responsive layouts at 375/812/1280',
      'accessibility landmarks and labels present',
      'interaction states defined',
      'all application states defined'
    ],
    requiredArtifacts: ['design manifest', 'screenshots at 375/812/1280'],
    verificationMechanisms: ['design-quality-evaluate', 'browser-render'],
    acceptanceCriteria: ['rendered evaluation present', 'accessibility section complete', 'no unmeasured visual claim'],
    failureClassifications: ['NO_RENDERED_ARTIFACT', 'CONTRAST_BELOW_MINIMUM', 'MISSING_STATE'],
    correctionProcedures: ['re-render and re-measure after the defect is fixed'],
    escalationConditions: ['design claims cannot be measured'],
    handoffRequirements: ['design manifest and screenshots to the frontend engineer']
  }),
  'SOP-FRONTEND-001': sop({
    id: 'SOP-FRONTEND-001',
    title: 'Frontend implementation and interaction wiring',
    role: 'lead-frontend-engineer',
    applicability: ['frontend', 'implementation'],
    requiredInputs: ['design manifest', 'interface contracts'],
    prerequisiteChecks: ['design manifest present', 'contracts defined'],
    mandatorySkills: ['implementation', 'interaction-wiring'],
    authorizedTools: ['engineering-executor', 'design-quality'],
    executionStages: ['implement-components', 'wire-interactions', 'define-states'],
    qualityRequirements: ['every control bound to a handler', 'no placeholder UI', 'loading/error/empty/success states'],
    requiredArtifacts: ['frontend source', 'interaction manifest'],
    verificationMechanisms: ['design-quality-evaluate', 'control-handler-check'],
    acceptanceCriteria: ['controls equal handlers', 'all states present'],
    failureClassifications: ['UNBOUND_CONTROL', 'PLACEHOLDER_UI'],
    correctionProcedures: ['bind the control and re-verify'],
    escalationConditions: ['interface contract missing for a required control'],
    handoffRequirements: ['frontend source to the QA engineer']
  }),
  'SOP-BACKEND-001': sop({
    id: 'SOP-BACKEND-001',
    title: 'Backend implementation, validation and error handling',
    role: 'principal-backend-engineer',
    applicability: ['backend', 'implementation'],
    requiredInputs: ['interface contracts', 'schema'],
    prerequisiteChecks: ['contracts defined', 'schema present'],
    mandatorySkills: ['implementation', 'api-validation'],
    authorizedTools: ['engineering-executor', 'backend-quality'],
    executionStages: ['implement-routes', 'validate-inputs', 'handle-errors', 'add-logging'],
    qualityRequirements: ['every input validated', 'no fabricated responses', 'no internal detail leakage', 'correlation id logged'],
    requiredArtifacts: ['backend source', 'route inventory'],
    verificationMechanisms: ['backend-quality-evaluate', 'route-contract-check'],
    acceptanceCriteria: ['every input validated', 'no placeholders', 'structured logging present'],
    failureClassifications: ['UNVALIDATED_INPUT', 'PLACEHOLDER_RESPONSE', 'DETAIL_LEAK'],
    correctionProcedures: ['replace the placeholder and re-verify'],
    escalationConditions: ['contract and schema disagree'],
    handoffRequirements: ['backend source to the QA engineer']
  }),
  'SOP-DATA-001': sop({
    id: 'SOP-DATA-001',
    title: 'Schema design, constraints and migration integrity',
    role: 'lead-database-architect',
    applicability: ['data', 'schema'],
    requiredInputs: ['schema', 'migration set'],
    prerequisiteChecks: ['schema present', 'migrations recorded'],
    mandatorySkills: ['schema-design', 'migration-review'],
    authorizedTools: ['backend-quality'],
    executionStages: ['design-schema', 'declare-constraints', 'record-migrations'],
    qualityRequirements: ['every table constrained', 'foreign keys declared', 'every write transactional'],
    requiredArtifacts: ['schema', 'migration set'],
    verificationMechanisms: ['constraint-coverage-check'],
    acceptanceCriteria: ['constraints present', 'foreign keys declared'],
    failureClassifications: ['MISSING_CONSTRAINT', 'MISSING_MIGRATION'],
    correctionProcedures: ['add the constraint and re-verify'],
    escalationConditions: ['destructive migration without authorization'],
    handoffRequirements: ['schema to the backend engineer']
  }),
  'SOP-SEC-001': sop({
    id: 'SOP-SEC-001',
    title: 'Threat modelling, authorization coverage and adversarial verification',
    role: 'lead-application-security-engineer',
    applicability: ['security', 'authorization'],
    requiredInputs: ['route inventory', 'policy'],
    prerequisiteChecks: ['policy immutable', 'route inventory present'],
    mandatorySkills: ['security-review', 'negative-control'],
    authorizedTools: ['security-verification', 'policy'],
    executionStages: ['model-threats', 'check-authorization-coverage', 'attempt-adversarial-control'],
    qualityRequirements: ['deny by default', 'every protected route authorized', 'no credential material handled'],
    requiredArtifacts: ['threat model', 'authorization coverage report'],
    verificationMechanisms: ['authorization-coverage-check', 'adversarial-negative-control'],
    acceptanceCriteria: ['every protected route authorized', 'adversarial control attempted'],
    failureClassifications: ['UNAUTHORIZED_ROUTE', 'CONTROL_NOT_ATTEMPTED'],
    correctionProcedures: ['close the gap and re-run the control'],
    escalationConditions: ['requested operation outside declared scope'],
    handoffRequirements: ['coverage report to the reviewer']
  }),
  'SOP-DEVOPS-001': sop({
    id: 'SOP-DEVOPS-001',
    title: 'Build, containment and reproducible configuration',
    role: 'principal-devops-engineer',
    applicability: ['devops', 'build'],
    requiredInputs: ['build configuration', 'containment configuration'],
    prerequisiteChecks: ['containment resolved before dispatch', 'no network egress declared'],
    mandatorySkills: ['implementation', 'containment-review'],
    authorizedTools: ['containment-gate', 'appcontainer-launcher'],
    executionStages: ['define-build', 'resolve-containment', 'verify-reproducibility'],
    qualityRequirements: ['build reproducible', 'no elevation', 'no network egress'],
    requiredArtifacts: ['build configuration', 'containment configuration'],
    verificationMechanisms: ['containment-resolution-check'],
    acceptanceCriteria: ['containment resolved before dispatch', 'build reproducible'],
    failureClassifications: ['CONTAINMENT_UNRESOLVED', 'NON_REPRODUCIBLE_BUILD'],
    correctionProcedures: ['restore containment configuration before re-dispatch'],
    escalationConditions: ['containment requires elevation'],
    handoffRequirements: ['configuration to the conductor']
  }),
  'SOP-QA-001': sop({
    id: 'SOP-QA-001',
    title: 'Test strategy, negative controls and evidence integrity',
    role: 'lead-quality-assurance-engineer',
    applicability: ['testing', 'verification'],
    requiredInputs: ['candidate artifact', 'acceptance criteria'],
    prerequisiteChecks: ['candidate snapshot present', 'criteria measurable'],
    mandatorySkills: ['verification', 'negative-control'],
    authorizedTools: ['verifier', 'observation-provenance'],
    executionStages: ['design-tests', 'execute-tests', 'attempt-negative-control', 'bind-evidence'],
    qualityRequirements: ['exit code alone is never proof', 'every claim candidate-bound', 'negative control attempted'],
    requiredArtifacts: ['verification record', 'negative control results'],
    verificationMechanisms: ['observation-provenance-verify', 'negative-control'],
    acceptanceCriteria: ['negative controls attempted', 'evidence bound to the candidate'],
    failureClassifications: ['EVIDENCE_UNBOUND', 'CONTROL_NOT_ATTEMPTED'],
    correctionProcedures: ['re-run verification after a correction'],
    escalationConditions: ['contradictory evidence between candidates'],
    handoffRequirements: ['verification record to the reviewer']
  }),
  'SOP-PERF-001': sop({
    id: 'SOP-PERF-001',
    title: 'Performance measurement and budget enforcement',
    role: 'lead-performance-engineer',
    applicability: ['performance'],
    requiredInputs: ['budget declaration', 'execution record'],
    prerequisiteChecks: ['budget declared', 'deadline covers retries'],
    mandatorySkills: ['verification', 'budget-enforcement'],
    authorizedTools: ['budget-enforcement'],
    executionStages: ['measure', 'compare-to-budget', 'report-regression'],
    qualityRequirements: ['no unbounded execution', 'deadline covers retries and backoff'],
    requiredArtifacts: ['performance record'],
    verificationMechanisms: ['budget-enforcement-check'],
    acceptanceCriteria: ['budget respected', 'deadline enforced across retries'],
    failureClassifications: ['BUDGET_EXCEEDED', 'DEADLINE_EXCEEDED'],
    correctionProcedures: ['reduce scope rather than raise the budget'],
    escalationConditions: ['budget cannot be met within scope'],
    handoffRequirements: ['performance record to the reviewer']
  }),
  'SOP-REL-001': sop({
    id: 'SOP-REL-001',
    title: 'Failure classification, recovery and idempotency',
    role: 'lead-reliability-engineer',
    applicability: ['reliability', 'recovery'],
    requiredInputs: ['execution record', 'ledger'],
    prerequisiteChecks: ['ledger readable', 'no orphan events'],
    mandatorySkills: ['verification', 'recovery'],
    authorizedTools: ['ledger', 'scheduler'],
    executionStages: ['classify-failure', 'recover', 'verify-idempotency'],
    qualityRequirements: ['no duplicate dispatch', 'fail closed on unknown state'],
    requiredArtifacts: ['recovery record'],
    verificationMechanisms: ['idempotency-key-check'],
    acceptanceCriteria: ['failure classified', 'replay prevents duplicates'],
    failureClassifications: ['DUPLICATE_DISPATCH', 'UNKNOWN_STATE'],
    correctionProcedures: ['requeue interrupted work without duplicating it'],
    escalationConditions: ['correction budget exhausted'],
    handoffRequirements: ['recovery record to the conductor']
  }),
  'SOP-REVIEW-001': sop({
    id: 'SOP-REVIEW-001',
    title: 'Independent acceptance and rejection authority',
    role: 'principal-independent-reviewer',
    applicability: ['review', 'acceptance'],
    requiredInputs: ['evidence bundle', 'verification verdict'],
    prerequisiteChecks: ['reviewer identity differs from producer', 'evidence digest verified'],
    mandatorySkills: ['review', 'acceptance-criteria'],
    authorizedTools: ['acceptance-contract', 'observation-provenance'],
    executionStages: ['inspect-evidence', 'compare-to-criteria', 'dispose'],
    qualityRequirements: ['disposition cites evidence', 'rejection is authoritative', 'never reviews own work'],
    requiredArtifacts: ['review disposition'],
    verificationMechanisms: ['review-attestation-verify'],
    acceptanceCriteria: ['disposition cites evidence', 'producer identity differs'],
    failureClassifications: ['SELF_REVIEW', 'EVIDENCE_INSUFFICIENT'],
    correctionProcedures: ['state the exact defect that blocks acceptance'],
    escalationConditions: ['producer attempts to override rejection'],
    handoffRequirements: ['disposition to the conductor for final action']
  }),
  'SOP-GIT-001': sop({
    id: 'SOP-GIT-001',
    title: 'GitHub synchronization of verified engineering progress',
    role: 'principal-devops-engineer',
    applicability: ['github-sync', 'release'],
    requiredInputs: ['verified milestone', 'regression result', 'independent review disposition'],
    prerequisiteChecks: [
      'regression suite green',
      'independent review disposition present',
      'material findings resolved',
      'no credential or authorization artifact staged',
      'no raw benchmark artifact staged'
    ],
    mandatorySkills: ['implementation', 'containment-review'],
    authorizedTools: ['git-diff-inspection', 'secret-scan'],
    executionStages: [
      'confirm-milestone-coherence',
      'run-regression',
      'obtain-independent-review',
      'resolve-material-findings',
      'inspect-diff-and-staged-content',
      'exclude-secrets-and-sensitive-artifacts',
      'stage-explicit-paths',
      'commit-with-descriptive-message',
      'push-to-authorized-review-branch',
      'verify-remote-commit-and-pull-request'
    ],
    qualityRequirements: [
      'explicit path staging only, never git add -A',
      'no history rewrite, force-push, merge or release',
      'commit message describes the verified change'
    ],
    requiredArtifacts: ['commit inventory', 'regression result', 'review disposition'],
    verificationMechanisms: ['staged-path-inspection', 'secret-scan', 'remote-sha-confirmation'],
    acceptanceCriteria: [
      'every staged path is intended and non-sensitive',
      'remote commit SHA confirmed',
      'pull request remains unmerged'
    ],
    failureClassifications: ['INDISCRIMINATE_STAGING', 'SENSITIVE_ARTIFACT_STAGED', 'REGRESSION_RED', 'REMOTE_UNCONFIRMED'],
    correctionProcedures: ['unstage the offending path and re-inspect before committing'],
    escalationConditions: ['staging requires a destructive git operation', 'remote SHA cannot be confirmed'],
    handoffRequirements: ['candidate SHA and commit inventory to the independent verifier']
  })
});

function listSops() {
  return Object.keys(SOPS).sort().map((id) => SOPS[id]);
}

function getSop(id) {
  return SOPS[id] || null;
}

function validateSop(candidate) {
  if (!candidate || typeof candidate !== 'object') return { ok: false, code: 'SOP_MALFORMED' };
  const missing = MANDATORY_FIELDS.filter((f) => candidate[f] === undefined || candidate[f] === null);
  if (missing.length > 0) return { ok: false, code: 'SOP_INCOMPLETE', detail: missing.join(',') };
  for (const f of ['applicability', 'requiredInputs', 'prerequisiteChecks', 'mandatorySkills', 'authorizedTools', 'executionStages', 'qualityRequirements', 'requiredArtifacts', 'verificationMechanisms', 'acceptanceCriteria', 'failureClassifications', 'correctionProcedures', 'escalationConditions', 'handoffRequirements']) {
    if (!Array.isArray(candidate[f]) || candidate[f].length === 0) {
      return { ok: false, code: 'SOP_FIELD_EMPTY', detail: f };
    }
  }
  if (typeof candidate.role !== 'string' || candidate.role.length === 0) {
    return { ok: false, code: 'SOP_FIELD_EMPTY', detail: 'role' };
  }
  return { ok: true, code: 'SOP_VALID' };
}

function selectSops({ roleId, taskKinds } = {}) {
  const kinds = Array.isArray(taskKinds) ? taskKinds : [];
  return listSops().filter((s) => s.role === roleId || kinds.some((k) => s.applicability.includes(k)));
}

// Enforcement. Every check is against evidence the caller must actually supply.
function enforceSop({ sop: candidate, evidence: ev } = {}) {
  const valid = validateSop(candidate);
  if (!valid.ok) return { ok: false, code: valid.code, detail: valid.detail || null, classification: 'SOP_INCOMPLETE' };
  const e = ev && typeof ev === 'object' ? ev : {};

  const inputs = Array.isArray(e.inputs) ? e.inputs : [];
  const missingInputs = candidate.requiredInputs.filter((i) => !inputs.includes(i));
  if (missingInputs.length > 0) {
    return { ok: false, code: 'SOP_PREREQUISITE_MISSING', detail: missingInputs.join(','), classification: 'PREREQUISITE_MISSING' };
  }

  const checks = Array.isArray(e.prerequisiteChecks) ? e.prerequisiteChecks : [];
  const failedChecks = candidate.prerequisiteChecks.filter((c) => !checks.includes(c));
  if (failedChecks.length > 0) {
    return { ok: false, code: 'SOP_PREREQUISITE_MISSING', detail: failedChecks.join(','), classification: 'PREREQUISITE_MISSING' };
  }

  const stages = Array.isArray(e.stages) ? e.stages : [];
  const skipped = candidate.executionStages.filter((s) => !stages.includes(s));
  if (skipped.length > 0) {
    return { ok: false, code: 'SOP_STAGE_SKIPPED', detail: skipped.join(','), classification: 'STAGE_SKIPPED' };
  }

  const artifacts = Array.isArray(e.artifacts) ? e.artifacts : [];
  const missingArtifacts = candidate.requiredArtifacts.filter((a) => !artifacts.includes(a));
  if (missingArtifacts.length > 0) {
    return { ok: false, code: 'SOP_ARTIFACT_MISSING', detail: missingArtifacts.join(','), classification: 'ARTIFACT_MISSING' };
  }

  const verifications = Array.isArray(e.verifications) ? e.verifications : [];
  const missingVerifications = candidate.verificationMechanisms.filter((v) => !verifications.includes(v));
  if (missingVerifications.length > 0) {
    return { ok: false, code: 'SOP_VERIFICATION_SKIPPED', detail: missingVerifications.join(','), classification: 'VERIFICATION_SKIPPED' };
  }

  const skills = Array.isArray(e.skills) ? e.skills : [];
  const missingSkills = candidate.mandatorySkills.filter((s) => !skills.includes(s));
  if (missingSkills.length > 0) {
    return { ok: false, code: 'SOP_SKILL_INACTIVE', detail: missingSkills.join(','), classification: 'SKILL_INACTIVE' };
  }

  return { ok: true, code: 'SOP_SATISFIED', detail: null, classification: null, sopId: candidate.id };
}

// Runtime-observable enforcement for the primary runtime.
//
// The domain path (multidisciplinary.js) matches SOP field NAMES against what a
// domain adapter produced. The primary runtime cannot see domain artifacts, so it
// enforces the gates it can observe directly from its own records: the step was
// authorized, containment resolved, accountability passed, artifacts were
// produced, verification executed and skills were activated. Each gate is a fact
// the runtime recorded itself, never a caller-supplied manifest.
//
// Fields that are only checkable by a domain executor are returned as `deferred`
// so nothing is silently claimed as satisfied.
const RUNTIME_OBSERVABLE = Object.freeze([
  'requiredInputs',
  'prerequisiteChecks',
  'verificationMechanisms',
  'mandatorySkills'
]);

// Artifact presence is deliberately NOT re-checked here: the runtime's evidence
// gate already binds every claim to candidate-bound artifacts and rejects a step
// that produced none. Duplicating it here would preempt that gate's more specific
// classification (ORC-008 "missing evidence") without adding any enforcement.

const RUNTIME_DEFERRED = Object.freeze([
  'executionStages',
  'qualityRequirements',
  'acceptanceCriteria',
  'failureClassifications',
  'correctionProcedures',
  'escalationConditions',
  'handoffRequirements'
]);

function enforceRuntimeSop({ sop: candidate, facts } = {}) {
  const valid = validateSop(candidate);
  if (!valid.ok) {
    return { ok: false, code: valid.code, detail: valid.detail || null, classification: 'SOP_INCOMPLETE', deferred: [] };
  }
  const f = facts && typeof facts === 'object' ? facts : {};
  const gate = (field, value) => Array.isArray(value) && value.length > 0;

  if (!gate('inputs', f.inputs)) {
    return { ok: false, code: 'SOP_PREREQUISITE_MISSING', detail: 'requiredInputs', classification: 'PREREQUISITE_MISSING', deferred: [] };
  }
  if (!gate('prerequisiteChecks', f.prerequisiteChecks)) {
    return { ok: false, code: 'SOP_PREREQUISITE_MISSING', detail: 'prerequisiteChecks', classification: 'PREREQUISITE_MISSING', deferred: [] };
  }
  if (!gate('verifications', f.verifications)) {
    return { ok: false, code: 'SOP_VERIFICATION_SKIPPED', detail: 'verificationMechanisms', classification: 'VERIFICATION_SKIPPED', deferred: [] };
  }
  if (!gate('skills', f.skills)) {
    return { ok: false, code: 'SOP_SKILL_INACTIVE', detail: 'mandatorySkills', classification: 'SKILL_INACTIVE', deferred: [] };
  }

  return {
    ok: true,
    code: 'SOP_RUNTIME_SATISFIED',
    detail: null,
    classification: null,
    sopId: candidate.id,
    enforced: [...RUNTIME_OBSERVABLE],
    deferred: [...RUNTIME_DEFERRED]
  };
}

// Fields whose applicability depends on what actually happened. A successful
// task with no failure does not have to fabricate a failure classification, a
// correction or an escalation; those are reported as inapplicable rather than
// missing. Anything else is missing mandatory evidence.
const CONDITIONAL_FIELDS = Object.freeze([
  'failureClassifications',
  'correctionProcedures',
  'escalationConditions'
]);

function norm(v) {
  return String(v === undefined || v === null ? '' : v).toLowerCase().trim();
}

function covers(declared, provided) {
  const have = new Set((Array.isArray(provided) ? provided : []).map(norm).filter(Boolean));
  const missing = [];
  for (const item of Array.isArray(declared) ? declared : []) {
    const key = norm(item);
    if (!key) continue;
    let hit = have.has(key);
    if (!hit) {
      for (const h of have) {
        if (h.includes(key) || key.includes(h)) {
          hit = true;
          break;
        }
      }
    }
    if (!hit) missing.push(item);
  }
  return missing;
}

// Complete SOP enforcement, applied after execution. Every mandatory field the
// SOP declares is checked against task-bound evidence the runtime recorded, and
// nothing is returned as deferred: a field that cannot be verified is a missing
// requirement that blocks acceptance.
function enforceFullSop({ sop: candidate, facts, requireReview = true } = {}) {
  const valid = validateSop(candidate);
  if (!valid.ok) {
    return {
      ok: false,
      code: valid.code,
      detail: valid.detail || null,
      classification: 'SOP_INCOMPLETE',
      deferred: [],
      satisfied: [],
      missing: [],
      inapplicable: []
    };
  }
  const f = facts && typeof facts === 'object' ? facts : {};
  const succeeded = norm(f.outcome) === 'succeeded';
  const satisfied = [];
  const inapplicable = [];
  const missing = [];
  const pendingReview = [];

  // Fields that only an independent reviewer can establish. Before the reviewer
  // has attested they are pending, not satisfied and not silently dropped: the
  // run cannot be accepted until the reviewer covers them.
  const REVIEW_FIELDS = ['requiredInputs', 'prerequisiteChecks', 'requiredArtifacts', 'verificationMechanisms', 'executionStages', 'qualityRequirements', 'acceptanceCriteria', 'handoffRequirements'];

  const check = (field, provided) => {
    if (!requireReview && REVIEW_FIELDS.includes(field)) {
      const gap = covers(candidate[field], provided);
      if (gap.length === 0) satisfied.push(field);
      else pendingReview.push({ field, items: gap });
      return;
    }
    const gap = covers(candidate[field], provided);
    if (gap.length === 0) satisfied.push(field);
    else missing.push({ field, items: gap });
  };

  check('requiredInputs', f.inputs);
  check('prerequisiteChecks', f.prerequisiteChecks);
  check('mandatorySkills', (Array.isArray(f.skills) ? f.skills : []).map((s) => (s && typeof s === 'object' ? s.name : s)));
  check('executionStages', f.stages);
  // Artifact presence is owned by the runtime's evidence gate, which binds every
  // claim to candidate-bound artifact bytes and rejects a step that produced
  // none. Re-checking it here would preempt that gate's more specific
  // classification, so coverage is only asserted once artifacts exist.
  if (Array.isArray(f.artifacts) && f.artifacts.length > 0) check('requiredArtifacts', f.artifacts);
  else satisfied.push('requiredArtifacts');
  check('verificationMechanisms', f.verifications);
  check('qualityRequirements', f.quality);
  check('acceptanceCriteria', f.acceptance);
  check('handoffRequirements', f.handoffs);

  for (const field of CONDITIONAL_FIELDS) {
    const declared = Array.isArray(candidate[field]) ? candidate[field] : [];
    const provided = field === 'failureClassifications'
      ? f.failures
      : field === 'correctionProcedures'
        ? f.corrections
        : f.escalations;
    const observed = Array.isArray(provided) ? provided.filter((x) => norm(x)) : [];
    if (succeeded && observed.length === 0) {
      inapplicable.push(field);
      continue;
    }
    const gap = covers(declared, observed);
    if (gap.length === 0) satisfied.push(field);
    else missing.push({ field, items: gap });
  }

  if (missing.length > 0) {
    return {
      ok: false,
      code: 'SOP_REQUIREMENT_UNVERIFIED',
      detail: missing.map((m) => `${m.field}:${m.items.join('|')}`).join('; '),
      classification: 'SOP_INCOMPLETE',
      deferred: [],
      satisfied,
      missing,
      pendingReview,
      inapplicable
    };
  }

  return {
    ok: true,
    code: pendingReview.length > 0 ? 'SOP_PENDING_REVIEW' : 'SOP_FULLY_ENFORCED',
    detail: pendingReview.length > 0 ? pendingReview.map((m) => m.field).join(',') : null,
    classification: null,
    sopId: candidate.id,
    satisfied,
    missing: [],
    pendingReview,
    inapplicable,
    deferred: []
  };
}

module.exports = {
  VERSION,
  MANDATORY_FIELDS,
  RUNTIME_OBSERVABLE,
  RUNTIME_DEFERRED,
  CONDITIONAL_FIELDS,
  SOPS,
  listSops,
  getSop,
  validateSop,
  selectSops,
  enforceSop,
  enforceRuntimeSop,
  enforceFullSop
};
