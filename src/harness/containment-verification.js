'use strict';

// Containment verification binding.
//
// A containment attestation says "this launcher was contained for this run". It
// does not say which containment instance was observed, and it is signed by a key
// that lives beside the trust roots. Binding the attestation to the controller's
// decision closes the gap between "a record exists" and "the independent party
// observed this exact instance contained".
//
// This module compares identifiers only. It creates no containment and grants no
// authority on its own.

function deny(code, detail) {
  return { ok: false, code, detail: detail || null };
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

// `attestation` is the validated containment attestation record, `decision` the
// validated controller decision, and `instanceId` the containment instance the
// runner is about to use.
function validateContainmentBinding({ attestation, decision, instanceId, launcherId, runId } = {}) {
  if (!isNonEmptyString(instanceId)) {
    return deny('CONTAINMENT_INSTANCE_MISSING', 'no containment instance identity was established');
  }
  if (!isPlainObject(attestation)) {
    return deny('CONTAINMENT_ATTESTATION_MISSING', 'no containment attestation supplied');
  }
  if (!isPlainObject(decision)) {
    return deny('CONTROLLER_DECISION_MISSING', 'no controller decision supplied');
  }
  if (decision.containmentVerified !== true) {
    return deny('CONTROLLER_CONTAINMENT_UNVERIFIED', 'the controller did not verify containment');
  }
  if (decision.instanceId !== instanceId) {
    return deny('CONTAINMENT_INSTANCE_MISMATCH', `controller observed instance ${decision.instanceId}`);
  }
  if (isNonEmptyString(attestation.instanceId) && attestation.instanceId !== instanceId) {
    return deny('CONTAINMENT_INSTANCE_MISMATCH', `attestation is bound to instance ${attestation.instanceId}`);
  }
  if (isNonEmptyString(launcherId) && isNonEmptyString(attestation.launcherId)
      && attestation.launcherId !== launcherId) {
    return deny('CONTAINMENT_ATTESTATION_LAUNCHER_MISMATCH', `attestation is bound to launcher ${attestation.launcherId}`);
  }
  if (isNonEmptyString(runId) && isNonEmptyString(decision.runId) && decision.runId !== runId) {
    return deny('CONTROLLER_DECISION_RUN_MISMATCH', `controller decision is bound to run ${decision.runId}`);
  }
  return {
    ok: true,
    code: 'CONTAINMENT_BOUND',
    detail: null,
    instanceId,
    launcherId: attestation.launcherId || launcherId || null
  };
}

module.exports = { validateContainmentBinding };
