# Controller descriptor, observation and consumption hardening

Parent: b24dcd9df588dc4592750ce1a5b9b17d9f182b9d.

Five failing adversarial tests first reproduced descriptor acceptance without
validation, cross-run/nonce/PID/stale authenticated observation reuse, unsigned
request PID, unsigned synthetic classification, and absent mandatory durable
operational decision consumption. A prior positive asymmetric-issuer test used
a symmetric descriptor fixture; the fixture was corrected to an actual signed
Ed25519 descriptor, not evidence of a provisioned host.

The issuer validates the descriptor, binds PID and observation run/nonce/time,
MACs provenance in decision /2, and requires the consumer's exact bindings.
Operational consumer resolution uses the protected public key and channel key
and a fixed separate durable replay state; prior /1 records cannot authorize
operational execution. The probe receives the fixed trust-root path; private
PEM/JWK/KeyObject or non-Ed25519 verification material is refused.
The standing interlock remains false, so the operational composition is not
reachable in a production run. Protected bootstrap, host-level PID/identity
and channel-key isolation, inventory coverage of new roots, and real
authorization and containment remain unresolved.

## Verification

Linux Node v24.24.0, partial checkout with permission-mode local fixtures:
- Producer suite: 45 previously passing, 5 intended RED failures;
  implementation then passes all 52 controls (7 added).
- Nine focused suites: **168 passed, zero failed/skipped**.
- Additional existing production-runner and trust-boundary suites under the
  same Linux permission environment: 99 total, 90 pass, 9 fail. The unchanged
  parent was reconstructed independently (changed source blobs checked against
  their Git object IDs) and run using identical permissions and source fixtures:
  99 total, 90 pass, same 9 failures (37, 38, 39, 47, 48, 49, 50, 57, 58).
  Test 37 is refused by Node's child-process permission; the remaining eight
  treat the Windows trust-root path as inside the Linux checkout. No test was
  changed or skipped to conceal the failures. The documented canonical Windows
  full suite has not been rerun.

No real provider transport, credentials, deployment, elevation, host
provisioning, financial expenditure, or independent self-acceptance. All
historical pins and existing settings remain unmodified by this increment.
