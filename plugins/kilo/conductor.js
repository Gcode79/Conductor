// Native Kilo server entry point candidate. No startup actions, automatic
// inference, configuration mutation, command injection or provider hooks.
import { createHooks } from './hooks.js';

export default {
  id: 'conductor',
  async server(_input, options) {
    return createHooks(options);
  }
};
