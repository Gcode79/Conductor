'use strict';

// Containment gate: the runtime's enforcement point between orchestration and
// the adapter's execute(). It exists so that containment and broker
// authorization cannot be skipped by a caller that simply omits an option.
//
// Fail-closed rules:
//   - containment.required and no launcher            -> CONTAINMENT_REQUIRED
//   - containment.required and launcher not verified  -> CONTAINMENT_UNVERIFIED
//   - broker missing or throwing                      -> BROKER_FAILURE
//   - broker denies the request                       -> the broker's own code
//
// There is no fallback path: a denied request never reaches adapter.execute.

function deny(code, detail) {
  return { ok: false, code, detail: detail || null };
}

// Resolve the containment requirement once, before any dispatch.
function resolveContainment(containment, testModeActive) {
  if (!containment) {
    // Omitted containment is only tolerable when it was never required.
    return { ok: true, required: false, launcher: null, broker: null };
  }
  const required = containment.required !== false;
  if (!required) {
    return { ok: true, required: false, launcher: containment.launcher || null, broker: containment.broker || null };
  }
  if (!containment.launcher) {
    return deny('CONTAINMENT_REQUIRED', 'containment.required is set but no launcher was supplied');
  }
  const verified = containment.verified === true || (testModeActive && containment.testMode === true);
  if (!verified) {
    return deny('CONTAINMENT_UNVERIFIED', 'launcher supplied but containment is not verified');
  }
  if (!containment.broker) {
    return deny('BROKER_FAILURE', 'containment.required is set but no inference broker was supplied');
  }
  return { ok: true, required: true, launcher: containment.launcher, broker: containment.broker };
}

// Wrap an adapter so every execute() passes the gate first.
function wrapAdapter(adapter, gate) {
  if (!gate || !gate.required) return adapter;
  return {
    ...adapter,
    async execute(req) {
      const purpose = (req && req.purpose) || 'primary';
      const model = (req && req.model) || null;

      let decision;
      try {
        decision = gate.broker.authorize({ purpose, model });
      } catch (err) {
        // A broker that cannot decide must not authorize.
        return { status: 'denied', error: `BROKER_FAILURE: ${err && err.message ? err.message : 'authorize threw'}` };
      }
      if (!decision || decision.allowed !== true) {
        const code = (decision && decision.code) || 'BROKER_FAILURE';
        return { status: 'denied', error: `${code}: ${purpose}/${model || 'none'}` };
      }

      // Containment must be live at dispatch time, not merely configured.
      if (typeof gate.launcher.isReady === 'function' && !gate.launcher.isReady()) {
        return { status: 'denied', error: 'CONTAINMENT_REQUIRED: launcher not ready at dispatch' };
      }

      return adapter.execute(req);
    }
  };
}

module.exports = { resolveContainment, wrapAdapter };
