'use strict';

// Inference broker: the single authorized egress point for model calls.
//
// The dispatch-level financial gate runs once, before a process is created. Kilo
// then generates its own internal requests (session titling, summarization,
// compaction, subagent, memory) that never pass through that gate. This broker
// closes that gap by authorizing EVERY request individually, keyed on purpose,
// and failing closed on anything it cannot classify.
//
// No network code here: the broker decides, it does not send. That keeps it
// testable offline and keeps credentials out of contained processes.

const PURPOSES = new Set(['primary', 'title', 'summarize', 'subagent', 'compaction', 'memory']);

function deny(code, detail) {
  return { allowed: false, code, detail: detail || null };
}

function createBroker({ allowedModels, allowedPurposes, audit } = {}) {
  const models = new Set(allowedModels || []);
  const purposes = allowedPurposes ? new Set(allowedPurposes) : PURPOSES;
  const log = Array.isArray(audit) ? audit : [];

  if (models.size === 0) {
    // Fail closed: a broker with no allowlist must not authorize anything.
    return {
      authorize() { return deny('NO_ALLOWLIST'); },
      audit: log,
      allowedModels: []
    };
  }

  function authorize(request) {
    const req = request || {};
    const purpose = req.purpose;
    const model = req.model;

    if (typeof purpose !== 'string' || purpose.length === 0) {
      log.push({ purpose: null, model: model || null, allowed: false, code: 'MISSING_PURPOSE' });
      return deny('MISSING_PURPOSE');
    }
    if (!purposes.has(purpose)) {
      log.push({ purpose, model: model || null, allowed: false, code: 'UNKNOWN_PURPOSE' });
      return deny('UNKNOWN_PURPOSE', purpose);
    }
    if (typeof model !== 'string' || model.length === 0) {
      log.push({ purpose, model: null, allowed: false, code: 'MISSING_MODEL' });
      return deny('MISSING_MODEL');
    }
    if (!models.has(model)) {
      log.push({ purpose, model, allowed: false, code: 'MODEL_NOT_ALLOWED' });
      return deny('MODEL_NOT_ALLOWED', model);
    }
    log.push({ purpose, model, allowed: true, code: 'ALLOWED' });
    return { allowed: true, code: 'ALLOWED', purpose, model };
  }

  return { authorize, audit: log, allowedModels: [...models], allowedPurposes: [...purposes] };
}

// Convenience: authorize a batch and report the first denial. Used by the
// qualification harness so a single bad auxiliary slot blocks the whole run.
function authorizeAll(broker, requests) {
  const results = [];
  for (const r of requests || []) {
    const d = broker.authorize(r);
    results.push(d);
    if (!d.allowed) return { ok: false, results, firstDenial: d };
  }
  return { ok: true, results, firstDenial: null };
}

module.exports = { PURPOSES, createBroker, authorizeAll };
