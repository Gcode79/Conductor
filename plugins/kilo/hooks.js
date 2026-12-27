// The helper is supplied by the already-installed host SDK. Tests use a
// disposable shape fixture; no SDK packages are installed by Conductor.
import preview from '../../src/integrations/plugin-preview.js';
import rehearsal from '../../src/integrations/plugin-rehearsal.js';

export function createHooks(tool) {
  if (typeof tool !== 'function' || typeof tool.schema?.string !== 'function') {
    throw new Error('KILO_PLUGIN_SDK_UNAVAILABLE');
  }
  const lifetime = new AbortController();
  const pending = new Set();
  function refusal(code) {
    return JSON.stringify({ ...preview.pluginStatus(), ok: false, code });
  }
  return {
    async dispose() {
      lifetime.abort();
      // No new work is admitted after abort. Let already-admitted, bounded
      // synthetic rehearsal calls settle before the host releases this hook.
      await Promise.allSettled([...pending]);
    },
    tool: {
      conductor_status: tool({
        description: 'Show Conductor plugin readiness and execution restrictions. No dispatch or provider contact.',
        args: {},
        async execute(args) {
          if (lifetime.signal.aborted) return refusal('PLUGIN_DISPOSED');
          if (!args || Object.getPrototypeOf(args) !== Object.prototype || Reflect.ownKeys(args).length !== 0) {
            return JSON.stringify({ ...preview.pluginStatus(), ok: false, code: 'PLUGIN_REQUEST_FIELD_REFUSED' });
          }
          return JSON.stringify(preview.pluginStatus());
        }
      }),
      conductor_preview: tool({
        description: 'Preview the Conductor core plan, professional roles and SOP requirements for an objective. Offline planning only; does not execute or accept work.',
        args: { objective: tool.schema.string().describe('Engineering objective to plan') },
        async execute(args) {
          if (lifetime.signal.aborted) return refusal('PLUGIN_DISPOSED');
          return JSON.stringify(preview.previewObjective(args));
        }
      }),
      conductor_rehearse: tool({
        description: 'Explicit isolated test-mode rehearsal of the actual Conductor workflow with a fixed deterministic mock adapter. No real implementation, provider contact, operational authorization, or independent acceptance.',
        args: { objective: tool.schema.string().describe('Engineering objective to rehearse offline') },
        async execute(args, context) {
          if (lifetime.signal.aborted) return refusal('PLUGIN_DISPOSED');
          const hostAbort = context?.abort;
          if (hostAbort !== undefined && !(hostAbort instanceof AbortSignal)) {
            return refusal('PLUGIN_ABORT_SIGNAL_INVALID');
          }
          const signal = hostAbort ? AbortSignal.any([lifetime.signal, hostAbort]) : lifetime.signal;
          const task = rehearsal.rehearseObjective(args, { signal });
          pending.add(task);
          try {
            return JSON.stringify(await task);
          } finally {
            pending.delete(task);
          }
        }
      })
    }
  };
}
