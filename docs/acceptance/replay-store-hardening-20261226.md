# Replay-store hardening — implementation evidence (2026-12-26)

Status: offline development evidence; independent acceptance pending.
Parent implementation: 189128c6cbd75386e3b92204c00d04b7a3d9f621.
RED checkpoint: c638c98bb09374e6a3512c81bd317791c859a299.

The RED tests reproduced seven store defects and two issuer defects before
correction. The store now refuses capacity exhaustion rather than evicting
active records, encodes structured binding tuples, rejects corrupt records,
never steals an aged lock, retains entries until their recorded expiry, and
refuses clocks behind the persisted successful observation. Issuance validates
integral signed dispatch ceilings and request/authorization timestamps, and
atomically binds cumulative issuance to the signed authorization's digest,
expiry and maximum dispatch count. The ceiling survives reopening and alternate
nonces. It is an issuance ceiling, not a proof of actual provider contact or
consumer-side single execution.

Schema /2 is deliberately incompatible with /1. An existing legacy store is
preserved and refused; migration/recovery needs separate authorization. An aged
lock is preserved, not automatically cleared. The protected directory and
controller identity are prerequisites, not properties established by this code.
Atomic replacement protects process-restart persistence; file fsync is attempted
outside Node permission mode, which disables that API. Power-loss durability
and protection against arbitrary external clock changes are not claimed.

## Executed locally

Linux, Node v24.24.0, partial source checkout, cleared environment, Node
permission mode, read access to checkout, write access only to test fixtures.
Command pattern (from checkout root):

    env -i PATH="$PATH" node --permission --allow-fs-read="$PWD" --allow-fs-write="$PWD/test/fixtures" test/<suite>.test.js

- replay-store-hardening: 9/9
- controller-issuer: 45/45
- deployment-composition: 23/23
- provisioning-transaction: 29/29
- Total: 106 passed, 0 failed/skipped.
- Two independent initialization processes: one initialized; one refused
  REPLAY_STATE_EXISTS. Eight independent consumers of the same binding:
  one true, seven false; a subsequent process returned false.
- Separate disposable fixture outside permission mode: initialized, consumed
  once, then refused after process restart (file flush path exercised).

This is not the canonical full Node 26 Windows suite, not host containment
qualification, not independent acceptance, and not operational authorization.
No provider contact, model dispatch, paid usage, elevation, credential access,
or host provisioning. Frozen historical artifacts and existing configuration
files are not modified. Interlock and release/benchmark gates remain unchanged.
