'use strict';

// Adapter-side compliance reporting.
//
// Five states are distinct and must not be conflated:
//   1. requirement declared        - the SOP says the stage is required
//   2. instruction delivered       - the contract carried the instruction
//   3. agent claims completion     - the model says it did the work
//   4. artifact or behaviour seen  - something observable exists
//   5. requirement verified        - an independent mechanism confirmed it
//
// Only state 5 may satisfy an evidence-based acceptance requirement. This module
// therefore reports only what the adapter actually observed (state 4). It does
// not echo the SOP's declared requirements back as if they had been met: an
// earlier version did exactly that, which made compliance circular and let a
// favourable report stand in for verification.
//
// Stages, quality, acceptance and handoffs are deliberately NOT populated here.
// They are established by the runtime's independent verification mechanisms
// (evidence gate, accountability, browser/backend probes, independent review).

function observedFrom(req, { toolCalls = 0, finalText = '' } = {}) {
  const contract = req && req.contract ? req.contract : null;
  if (!contract) return undefined;
  const observed = [];
  if (Number.isInteger(toolCalls) && toolCalls > 0) observed.push('tool-calls-observed');
  if (typeof finalText === 'string' && finalText.trim().length > 0) observed.push('model-output-observed');
  return {
    // Facts the adapter can attest to from its own transport record.
    observed,
    toolCalls: Number.isInteger(toolCalls) ? toolCalls : 0,
    // Explicitly empty: these are not the adapter's to assert.
    stages: [],
    quality: [],
    acceptance: [],
    handoffs: [],
    failures: [],
    corrections: [],
    escalations: []
  };
}

// Retained for callers that construct the base result before the transport runs.
// It reports no satisfied requirement, only the invocation's own identity.
function complianceFrom(req) {
  const contract = req && req.contract ? req.contract : null;
  if (!contract) return undefined;
  return {
    observed: [],
    toolCalls: 0,
    stages: [],
    quality: [],
    acceptance: [],
    handoffs: [],
    failures: [],
    corrections: [],
    escalations: []
  };
}

module.exports = { complianceFrom, observedFrom };
