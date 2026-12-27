'use strict';

// Read-only host plugin preview. Reuse the existing core planner; never invoke
// the execution adapter or authorize a run from a host-provided request.
const crypto = require('node:crypto');
const { classifyIntent } = require('../core/intent');
const { matchCapabilities } = require('../core/capability');
const { planSteps } = require('../core/runtime');
const { buildDag } = require('../core/scheduler');
const { classifyTaskKind } = require('../core/execution-contract');
const { leadershipForTask, getLeadershipRole } = require('../core/leadership');
const { getSop } = require('../core/sop-registry');

const MAX_OBJECTIVE_BYTES = 16384;

function pluginStatus() {
  return {
    schema: 'conductor.host-plugin-preview/1',
    execution: 'DISABLED',
    nativeHostQualification: 'NOT_VERIFIED',
    acceptance: 'NOT_EVALUATED',
    zeroCostCeilingUsd: 0,
    dispatches: 0,
    providerContact: 'NO',
    costUsd: 0
  };
}

function deny(code) {
  return { ...pluginStatus(), ok: false, code };
}

function professionalPreview(step, objective) {
  const discipline = classifyTaskKind({
    baseRole: step.role, capabilityId: step.capabilityId || 'direct', text: objective, kind: step.kind
  });
  if (!discipline.ok) return { status: discipline.code, model: 'NOT_SELECTED' };
  const role = getLeadershipRole(leadershipForTask(discipline.kind));
  const sop = role && getSop(role.sopId);
  if (!role || !sop) return { status: 'SOP_MISSING', model: 'NOT_SELECTED' };
  return {
    status: 'PROPOSED_NOT_ACTIVATED',
    taskKind: discipline.kind,
    roleId: role.id,
    title: role.title,
    sopId: sop.id,
    sopVersion: sop.version,
    mandatorySkills: [...sop.mandatorySkills],
    model: 'NOT_SELECTED'
  };
}

function previewObjective(request) {
  if (!request || typeof request !== 'object' || Array.isArray(request)
      || Object.getPrototypeOf(request) !== Object.prototype) return deny('PLUGIN_REQUEST_INVALID');
  if (Reflect.ownKeys(request).some(key => key !== 'objective')) return deny('PLUGIN_REQUEST_FIELD_REFUSED');
  const descriptor = Object.getOwnPropertyDescriptor(request, 'objective');
  if (!descriptor || typeof descriptor.value !== 'string') return deny('PLUGIN_OBJECTIVE_INVALID');
  const objective = descriptor.value.trim();
  if (!objective || Buffer.byteLength(objective, 'utf8') > MAX_OBJECTIVE_BYTES) return deny('PLUGIN_OBJECTIVE_INVALID');

  const classification = classifyIntent({ text: objective });
  if (classification.rejectReason) return deny('PLUGIN_INTENT_REFUSED');
  const match = matchCapabilities({ text: objective });
  if (match.selected.length === 0 && classification.verificationDepth !== 'none') return deny('PLUGIN_CAPABILITY_UNRESOLVED');
  const planned = planSteps({ classification, capabilities: match.selected });
  const dag = buildDag(planned);
  if (!dag.ok) return deny('PLUGIN_PLAN_INVALID');

  const body = {
    ...pluginStatus(),
    ok: true,
    code: 'OFFLINE_PLAN_PREVIEW',
    objectiveDigest: crypto.createHash('sha256').update(objective, 'utf8').digest('hex'),
    classification,
    capabilities: match.selected.map(c => c.id),
    steps: planned.map(step => ({ ...step, professional: professionalPreview(step, objective) })),
    waves: dag.waves
  };
  return { ...body, planDigest: crypto.createHash('sha256').update(JSON.stringify(body), 'utf8').digest('hex') };
}

module.exports = { pluginStatus, previewObjective };
