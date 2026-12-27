// Kilo 7.11.2/7.11.3 tool registry accepts plain JSON Schema property
// definitions as well as Zod. The legacy JSON Schema path does not perform
// host-side argument validation: each tool must enforce its own contract.
import preview from '../../src/integrations/plugin-preview.js';
import rehearsal from '../../src/integrations/plugin-rehearsal.js';

// The host passes per-plugin options as the second server argument. Do not
// read or mutate the host's global config or use context.config as authority.
function normalizeOptions(raw) {
  const defaults = { enabled: true, mode: 'offline', maxDispatches: rehearsal.CALL_CEILING };
  const invalid = Object.freeze({ enabled: false, requestedMode: null, mode: 'offline',
    maxSimulatedDispatches: 0, code: 'PLUGIN_OPTIONS_REFUSED' });
  try {
    const values = { ...defaults };
    if (raw !== undefined) {
      if (!raw || Object.getPrototypeOf(raw) !== Object.prototype) return invalid;
      for (const key of Reflect.ownKeys(raw)) {
        if (!Object.hasOwn(defaults, key)) return invalid;
        const descriptor = Object.getOwnPropertyDescriptor(raw, key);
        if (!descriptor || !Object.hasOwn(descriptor, 'value')) return invalid;
        values[key] = descriptor.value;
      }
    }
    if (typeof values.enabled !== 'boolean' || !['offline', 'operational'].includes(values.mode) ||
        !Number.isSafeInteger(values.maxDispatches) || values.maxDispatches < 1 ||
        values.maxDispatches > rehearsal.CALL_CEILING) return invalid;
    return Object.freeze({ enabled: values.enabled, requestedMode: values.mode, mode: 'offline',
      maxSimulatedDispatches: values.maxDispatches,
      code: values.mode === 'operational' ? 'TRUSTED_OS_BOUNDARY_UNAVAILABLE' : 'OFFLINE_ONLY' });
  } catch {
    return invalid;
  }
}

export function createHooks(options) {
  const settings = normalizeOptions(options);
  const lifetime = new AbortController();
  const pending = new Set();
  function refusal(code) {
    return JSON.stringify({ ...preview.pluginStatus(), pluginOptions: settings, ok: false, code });
  }
  function inactiveCode() {
    return settings.code === 'PLUGIN_OPTIONS_REFUSED' ? settings.code : 'PLUGIN_DISABLED';
  }
  return {
    async dispose() {
      lifetime.abort();
      // No new work is admitted after abort. Let already-admitted, bounded
      // synthetic rehearsal calls settle before the host releases this hook.
      await Promise.allSettled([...pending]);
    },
    tool: {
      conductor_status: {
        description: 'Show Conductor plugin readiness and execution restrictions. No dispatch or provider contact.',
        args: {},
        async execute(args) {
          if (lifetime.signal.aborted) return refusal('PLUGIN_DISPOSED');
          if (!args || Object.getPrototypeOf(args) !== Object.prototype || Reflect.ownKeys(args).length !== 0) {
            return JSON.stringify({ ...preview.pluginStatus(), ok: false, code: 'PLUGIN_REQUEST_FIELD_REFUSED' });
          }
          if (settings.code === 'PLUGIN_OPTIONS_REFUSED') return refusal(settings.code);
          return JSON.stringify({ ...preview.pluginStatus(), pluginOptions: settings });
        }
      },
      conductor_preview: {
        description: 'Preview the Conductor core plan, professional roles and SOP requirements for an objective. Offline planning only; does not execute or accept work.',
        args: { objective: { type: 'string', description: 'Engineering objective to plan' } },
        async execute(args) {
          if (lifetime.signal.aborted) return refusal('PLUGIN_DISPOSED');
          if (!settings.enabled) return refusal(inactiveCode());
          return JSON.stringify(preview.previewObjective(args));
        }
      },
      conductor_rehearse: {
        description: 'Explicit isolated test-mode rehearsal of the actual Conductor workflow with a fixed deterministic mock adapter. No real implementation, provider contact, operational authorization, or independent acceptance.',
        args: { objective: { type: 'string', description: 'Engineering objective to rehearse offline' } },
        async execute(args, context) {
          if (lifetime.signal.aborted) return refusal('PLUGIN_DISPOSED');
          if (!settings.enabled) return refusal(inactiveCode());
          const hostAbort = context?.abort;
          if (hostAbort !== undefined && !(hostAbort instanceof AbortSignal)) {
            return refusal('PLUGIN_ABORT_SIGNAL_INVALID');
          }
          const signal = hostAbort ? AbortSignal.any([lifetime.signal, hostAbort]) : lifetime.signal;
          const task = rehearsal.rehearseObjective(args, { signal, maxSimulatedDispatches: settings.maxSimulatedDispatches });
          pending.add(task);
          try {
            return JSON.stringify(await task);
          } finally {
            pending.delete(task);
          }
        }
      }
    }
  };
}
