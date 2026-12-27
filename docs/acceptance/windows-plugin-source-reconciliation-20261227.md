# Windows plugin source reconciliation — 2026-12-27

Parent development commit: `463b9ae07ad16ddefb5ee6ea39b100bf8e5d0e4f`.

## Exact source recovered

Both operator-supplied ZIPs and their checksum manifest were received. Archive
SHA-256, sizes, exact six regular-file contents, Git blob IDs and SHA-256
digests independently matched. No additional file was used from the archives.

| Archive | Bytes | SHA-256 |
| --- | ---: | --- |
| conductor-a4aa7f8-source.zip | 9018 | `22b34cf1fdfa037e454161602d1d387f38282a35a256acf30ef5f551e751b832` |
| conductor-90cf791-source.zip | 6920 | `122803ff18a7b68963774a276efd3245536d3fc2512fe3c48b7b429f4a40a92e` |

| File version | Git blob | SHA-256 |
| --- | --- | --- |
| a4aa7f8 plugin/conductor-plugin.json | `cd2d59a7d9693771d041ca35d53248d1eab597d5` | `4b9333070596c464894f1f7a93cd42fbf01ae04ca5c61eba1baaff85c3a6983a` |
| a4aa7f8 plugin/index.js | `27f78e2e8968c5f3e25e0946823e38a341364cdb` | `6349edbc193000b87db40d0f65ce99f1efb85718d8888ae8e1c73ea0e90716cd` |
| a4aa7f8 scripts/install-plugin.js | `aebe1867c9c49bb013780e5d4169d2704476c946` | `2916728169d4e6d94edd3983aecf106d42d0a7ab2c65f04476510fd605d38405` |
| a4aa7f8 test/plugin-contract.test.js | `670fa4dab2293c78f3218cc76cfe78ae500a4f36` | `0fc0fb5a33cd038d91af48c45aa89244d895ecbfb18eb9cd5757b5e2a80748ba` |
| 90cf791 plugin/index.js | `6ec3580253adf96ebd4068cec16ca730598a69d4` | `78fe13652166c3eff7f73f163b62ea6cab76a902b74487e788aabb5e07faf00f` |
| 90cf791 test/plugin-contract.test.js | `5365aa3dfeb5bce7a173e82b1bb6ad61f16be183` | `ae61ed6643bae8d10cba142e9d4f1d00d2c3a0122aee318c5a2cd944a50ebe17` |

GitHub create-tree from the published earlier 33-file checkpoint
`3b69d7123e6ff571bb3659ef5d0e923c445b617b` with the actual four initial
source blobs returned `81f158bf08d212211d5a0547061ff5bab2b94c98`.
Replacing the two actual successor blobs returned
`1c34af9ed0ad9bc17d054f827112095959779625`.
Both are exact matches to the reported local commit trees. The original
commit identities were not recreated: author/committer headers and the local
commit objects are not transferred. No reference was set to either older
tree. The uploaded archives and local commits preserve their contents;
the older 33 paths remain accounted for by the prior reconciliation.
Do not merge either old tree over the subsequent security corrections.

## Source findings and disposition

The local CJS implementation is not the SDK-free JSON Schema implementation
published on the development branch. It declares non-host hooks and no
native tool map. The exact v7.11.3
[plugin service](https://github.com/Kilo-Org/kilocode/blob/aa27ed15d30ed35ef30056381b4cb3090ad472f3/packages/opencode/src/plugin/index.ts)
and [plugin interface](https://github.com/Kilo-Org/kilocode/blob/aa27ed15d30ed35ef30056381b4cb3090ad472f3/packages/plugin/src/index.ts)
are byte-identical to the reviewed v7.11.2 source. The service supports
legacy function exports and iterates distinct callable exports; the old
module exports multiple helpers. This is a source compatibility concern,
not an observed installed-host load result. The same service calls the
server with `input, load.options` and notifies `config(cfg)` without
using its return as a configuration getter. `beforeDispatch`, `resolveRole`
and `matchCapabilities` are not declared host interception callbacks.

Review of the exact successor source identified these defects:

- The old dispatch gate permits an empty request, absent price verification,
  and negative counters; it only refuses explicit paid/false-pricing or
  specific operational input. It is not a fail-closed dispatch interlock.
- Direct role lookup admits inherited prototype properties. It is not the
  task-derived leadership/SOP assignment in the active planner.
- The old capability hook passes an array to the core's `{ text }` API,
  reports permission even when zero capabilities match and a refusal exists.
- The old installer rewrites JSONC as JSON, removes comments, searches for a
  case-insensitive substring rather than exact owned entry identity, and can
  delete unrelated plugin entries. Its state file is not bound to config
  identity or exclusive ownership. The test suite's structural equality
  assertions do not prove byte preservation or safe reversal.
- The old manifest advertises external skill and command paths, but the
  source archives and full trees contain no added entries beneath those
  paths. Do not infer ECC affiliation or native discovery from its manifest
  fields; the active package uses the verified server export contract. The
  historical manifest's license metadata is not adopted.

Reproduced on dependency-free Node v24.24.0 using the exact old version
source and the four relevant core/model-capability files, whose Git blob
identities also match the common parent. No actual host or config was used.
All writes were restricted to disposable project-local copies.

- Exact old 28-test suite under Node permissions in a neutral directory:
  **25/28 pass, 3 fail, exit 1.** The failures are installer registration,
  idempotency and uninstall, because the checkout pathname lacks the
  substring used as its identity.
- Same exact inputs copied into a sibling directory whose name contains
  Conductor: **28/28 pass, exit 0.** Thus the Windows report's green tests
  do not disprove path-sensitive defects.
- Additional synthetic negative controls independently observed
  all three invalid dispatch requests permitted, inherited constructor role
  accepted, capability count zero with allow true, unrelated entry removal
  and comment loss. Dry-run itself left the fixture unchanged. Never run the
  historical installer against a live configuration.

## What was integrated

The legitimate instance-level controls from the old plugin are implemented
through the actual source-reviewed second server argument. The active ESM
plugin retains its three SDK-free tools and disposal lifecycle; no legacy
entry point, installer, unrecognized interception hooks, broad matching, or
operational fallback enters active development.

- Absent options retain current offline defaults and the existing 12-call
  synthetic ceiling. An explicit legacy `maxDispatches: 10` is supported
  as a stricter synthetic ceiling, not a live model allowance.
- The options object is validated and snapshotted. Disabled or malformed
  settings do not admit preview/rehearsal work; unknown fields and accessor
  settings are refused. An operational request reports the boundary refusal
  and remains offline. No global configuration read or write.
- The instance ceiling can only reduce the existing maximum; it binds both
  the core runtime budget and independent mock adapter count. Invalid direct
  rehearsal ceilings refuse before allocating evidence. The result includes
  the simulated ceiling, and the ledger's budget hash is checked against the
  actual fixed budget passed to the core.
- The actual professional-role and capability assignment, independent-review
  contract, test-mode flag, lifecycle cancellation, privacy and financial
  interlocks remain in the existing implementation. No model dispatch is
  authorized.

## Project storage boundary

Keep all Conductor project source, offline tests, evidence, disposable
qualification work and handoff packages within the verified repository
root. Store local handoff ZIPs, metadata and extracted review copies in
`evidence/reconciliation/<handoff-id>/`, not an external temporary folder.
This directory is ignored by Git; commit reviewed source and sanitized
provenance evidence only, not raw archives or machine-specific metadata.
The uploaded archives were copied byte-for-byte into the project-local
reconciliation directory; disposable review copies are located there.
This does not authorize relocating the existing Kilo/ECC configuration,
credential stores, OS-protected trust root, AppContainer state, or any
other external infrastructure with a distinct security boundary. Do not
move or provision those resources.

## Verification

Modern SDK-free plugin and selected regression suites, Linux Node v24.24.0,
restricted dependency-free local diagnostic: **215/215 tests pass**, zero
failures, cancellations, skips or TODOs, exit 0. Five added regressions
cover actual second-argument options, disabled instances, immutability/
isolation, operational downgrade, invalid options, hard call ceilings and
ledger budget binding. This is not the canonical Windows Node >=26 test,
actual native host registration, or independent acceptance. No configuration,
provider credential, protected store, frozen manifest, addition of old source
paths to the development tree, paid inference, package installation or hosted workflow was initiated
by this development change. Operational readiness remains NOT_READY.
