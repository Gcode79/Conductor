# Kilo native-shaped plugin preview — offline evidence

Requirements checkpoint: 362a0dbeecd232554e8c1016283a60a0045350f9.

Source: `plugins/kilo/`, `src/integrations/plugin-preview.js`.
Official interface reference: https://kilo.ai/docs/automate/extending/plugins.
The host entry is a server plugin candidate, not installed or native-qualified.

RED: missing new integration module, exit 1. GREEN: Linux Node v24.24.0,
partial checkout, empty environment except PATH, permission model with read only:

    env -i PATH="$PATH" node --permission --allow-fs-read="$PWD" test/kilo-plugin-preview.test.js

8 tests, 8 passed, 0 failed, 0 skipped. The tests invoke actual core planSteps,
classifyIntent, matchCapabilities, buildDag and professional/SOP registries, and
the native-shaped tool definitions with a disposable SDK helper fixture.
They validate deterministic planning, bounded and strict request shape,
professional selection, no raw objective echo, explicit disabled execution,
and the module entry export. They do not invoke the host SDK or claim actual
host startup, actual skill activation, native registration, or full execution.

No host configuration, credential, historical pin, or interlock changed. No
provider contact or dependency installation. No release or self-acceptance.
