'use strict';

// Contained-agent identity verification.
//
// An AppContainer process is not "contained" merely because its integrity level
// sits below High. This module requires the specific AppContainer SID named in
// protected policy, a capability set that is a subset of the authorized set, a
// process identity distinct from the controller, and a containment instance
// bound to the run. Anything less is refused.
//
// No process is spawned here; this module only decides.

const SID_PATTERN = /^S-1-[0-9-]+$/i;

function deny(code, detail) {
  return { ok: false, code, detail: detail || null };
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function normalizeSid(v) {
  return isNonEmptyString(v) ? v.trim().toLowerCase() : null;
}

function verifyContainedIdentity({ policy, observed, runId, instanceId } = {}) {
  if (!isPlainObject(policy) || !isPlainObject(policy.containment)) {
    return deny('CONTAINMENT_POLICY_MISSING', 'protected containment policy is required');
  }
  if (!isPlainObject(observed)) {
    return deny('CONTAINMENT_OBSERVATION_MISSING', 'observed containment state is required');
  }

  const expectedSid = normalizeSid(policy.containment.appContainerSid);
  const observedSid = normalizeSid(observed.appContainerSid);

  // Integrity level alone is explicitly insufficient.
  if (!observedSid) {
    return deny('CONTAINMENT_IDENTITY_UNVERIFIED', 'no AppContainer identity was observed; integrity level alone is not containment');
  }
  if (!SID_PATTERN.test(observedSid)) {
    return deny('CONTAINMENT_IDENTITY_UNVERIFIED', 'observed AppContainer identity is not a security identifier');
  }
  if (observedSid !== expectedSid) {
    return deny('CONTAINMENT_IDENTITY_MISMATCH', `observed ${observedSid} is not the authorized ${expectedSid}`);
  }

  if (observed.appContainerPresent !== true) {
    return deny('CONTAINMENT_IDENTITY_UNVERIFIED', 'AppContainer token was not present on the process');
  }

  const authorized = Array.isArray(policy.containment.capabilities)
    ? policy.containment.capabilities.map((c) => String(c).trim().toLowerCase())
    : [];
  const held = Array.isArray(observed.capabilities)
    ? observed.capabilities.map((c) => String(c).trim().toLowerCase())
    : [];
  const excess = held.filter((c) => !authorized.includes(c));
  if (excess.length > 0) {
    return deny('CONTAINMENT_CAPABILITY_EXCESS', `unauthorized capabilities held: ${excess.join(', ')}`);
  }

  const controllerSid = normalizeSid(policy.controllerSid);
  const agentSid = normalizeSid(observed.agentSid);
  if (!agentSid) return deny('CONTAINMENT_IDENTITY_UNVERIFIED', 'agent process identity was not observed');
  if (agentSid === controllerSid) {
    return deny('CONTROLLER_SHARED_IDENTITY', 'agent and controller share one identity');
  }

  if (isNonEmptyString(runId) && observed.runId !== runId) {
    return deny('CONTAINMENT_INSTANCE_MISMATCH', 'observed run does not match the authorized run');
  }
  if (isNonEmptyString(instanceId) && observed.instanceId !== instanceId) {
    return deny('CONTAINMENT_INSTANCE_MISMATCH', 'observed containment instance does not match');
  }

  return {
    ok: true,
    code: 'CONTAINMENT_IDENTITY_VERIFIED',
    detail: null,
    appContainerSid: observedSid,
    capabilities: held
  };
}

module.exports = { verifyContainedIdentity };
