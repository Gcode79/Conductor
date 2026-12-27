// Native Kilo server entry point candidate. No startup actions, automatic
// inference, configuration mutation, command injection or provider hooks.
import { createHooks } from './hooks.js';

export default {
  id: 'conductor',
  async server() {
    let sdk;
    try {
      sdk = await import('@kilocode/plugin/tool');
    } catch {
      throw new Error('KILO_PLUGIN_SDK_UNAVAILABLE');
    }
    return createHooks(sdk.tool);
  }
};
