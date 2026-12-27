// The helper is supplied by the already-installed host SDK. Tests use a
// disposable shape fixture; no SDK packages are installed by Conductor.
import preview from '../../src/integrations/plugin-preview.js';
import rehearsal from '../../src/integrations/plugin-rehearsal.js';

export function createHooks(tool) {
  if (typeof tool !== 'function' || typeof tool.schema?.string !== 'function') {
    throw new Error('KILO_PLUGIN_SDK_UNAVAILABLE');
  }
  return {
    tool: {
      conductor_status: tool({
        description: 'Show Conductor plugin readiness and execution restrictions. No dispatch or provider contact.',
        args: {},
        async execute(args) {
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
          return JSON.stringify(preview.previewObjective(args));
        }
      }),
      conductor_rehearse: tool({
        description: 'Explicit isolated test-mode rehearsal of the actual Conductor workflow with a fixed deterministic mock adapter. No real implementation, provider contact, operational authorization, or independent acceptance.',
        args: { objective: tool.schema.string().describe('Engineering objective to rehearse offline') },
        async execute(args, context) {
          return JSON.stringify(await rehearsal.rehearseObjective(args, { signal: context?.abort }));
        }
      })
    }
  };
}
